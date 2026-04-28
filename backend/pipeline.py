"""
Spine MRI analysis pipeline: TotalSpineSeg segmentation → SpineNet grading.

Outputs structured JSON per disc level:
  { level, pfirrmann_grade, stenosis_severity, confidence_score }
"""
import sys
import os
import json
import tempfile
import shutil
from pathlib import Path
from typing import Optional

import numpy as np
import nibabel as nib
import torch
import torch.serialization

# SpineNet weights were saved with an older PyTorch that included numpy scalars.
# PyTorch 2.6+ requires these to be explicitly allowlisted.
import numpy.core.multiarray
torch.serialization.add_safe_globals([numpy.core.multiarray.scalar])

# SpineNet lives in models/SpineNet — add to path
SPINENET_PATH = Path(__file__).parent.parent / "models" / "SpineNet"
sys.path.insert(0, str(SPINENET_PATH))

TOTALSPINESEG_DATA = Path(__file__).parent.parent / "models" / "totalspineseg_weights"

# ---------------------------------------------------------------------------
# Device selection
# ---------------------------------------------------------------------------

def _get_device() -> str:
    if torch.backends.mps.is_available():
        return "mps"
    return "cpu"


# ---------------------------------------------------------------------------
# Image loading helpers
# ---------------------------------------------------------------------------

def load_nifti(path: str) -> tuple[np.ndarray, np.ndarray]:
    """Return (volume, pixel_spacing_mm) from a NIfTI file.

    Volume shape: (H, W, num_sagittal_slices) as expected by SpineNet.
    pixel_spacing: [row_mm, col_mm]
    """
    img = nib.load(path)
    data = img.get_fdata().astype(np.float32)
    zooms = img.header.get_zooms()[:3]

    # NIfTI canonical storage is typically (x, y, z).
    # SpineNet expects (height, width, num_sagittal_slices).
    # Treat the first two dims as spatial and the third as slices.
    if data.ndim == 4:
        data = data[..., 0]  # drop 4th dim if present

    # SpineNet expects a scalar pixel spacing (mean of in-plane spacing)
    pixel_spacing = float(np.mean([zooms[0], zooms[1]]))
    return data, pixel_spacing


def load_dicom(folder_path: str) -> tuple[np.ndarray, float]:
    """Load a DICOM series folder via SpineNet's loader."""
    from spinenet.io import load_dicoms_from_folder
    # Some DICOM series (including SpineNet's own examples) omit SliceThickness
    # and ImageOrientationPatient. Provide sagittal defaults.
    overwrites = {
        "SliceThickness": [2],
        "ImageOrientationPatient": [0, 1, 0, 0, 0, -1],
    }
    scan = load_dicoms_from_folder(
        folder_path, require_extensions=False, metadata_overwrites=overwrites
    )
    return scan.volume, float(scan.pixel_spacing)


# ---------------------------------------------------------------------------
# TotalSpineSeg segmentation (optional — provides 3D mask for visualisation)
# ---------------------------------------------------------------------------

def run_totalspineseg(
    nifti_path: str,
    output_dir: str,
    quiet: bool = True,
) -> Optional[str]:
    """
    Run TotalSpineSeg on a NIfTI file.  Downloads weights on first use.

    Returns path to the output segmentation NIfTI, or None on failure.
    """
    try:
        from totalspineseg import install_weights
        from totalspineseg.inference import inference
        from totalspineseg.utils.utils import ZIP_URLS

        data_path = TOTALSPINESEG_DATA
        data_path.mkdir(parents=True, exist_ok=True)

        # Install weights if not already present
        for dataset, url in ZIP_URLS.items():
            dataset_path = data_path / "nnUNet_results" / "Dataset" / dataset
            if not dataset_path.exists():
                print(f"Downloading TotalSpineSeg weights: {dataset} …")
                install_weights(
                    nnunet_dataset=dataset,
                    zip_url=url,
                    results_folder=str(data_path / "nnUNet_results"),
                    exports_folder=str(data_path / "exports"),
                )

        input_dir = Path(tempfile.mkdtemp())
        shutil.copy(nifti_path, input_dir / Path(nifti_path).name)

        out_path = Path(output_dir)
        out_path.mkdir(parents=True, exist_ok=True)

        inference(
            input_path=input_dir,
            output_path=out_path,
            data_path=data_path,
            default_release="r20241005",
            device="cpu",
            quiet=quiet,
        )

        # Find the output segmentation file
        seg_files = list(out_path.rglob("*.nii.gz"))
        if seg_files:
            return str(seg_files[0])

    except Exception as exc:
        print(f"[TotalSpineSeg] skipped — {exc}")

    return None


# ---------------------------------------------------------------------------
# SpineNet grading
# ---------------------------------------------------------------------------

STENOSIS_MAP = {1: "normal", 2: "mild", 3: "moderate", 4: "severe"}


def _stenosis_label(value: float) -> str:
    grade = int(round(value))
    return STENOSIS_MAP.get(grade, "severe" if grade > 4 else "normal")


def run_spinenet(
    volume: np.ndarray,
    pixel_spacing: np.ndarray,
    device: str,
) -> list[dict]:
    """
    Detect vertebrae and grade IVDs.  Returns a list of per-level dicts.
    """
    from spinenet import SpineNet

    print(f"[SpineNet] Loading models on device={device} …")
    spnt = SpineNet(device=device, verbose=False)

    print("[SpineNet] Detecting vertebrae …")
    vert_dicts = spnt.detect_vb(volume, pixel_spacing)
    if not vert_dicts:
        raise RuntimeError("SpineNet detected 0 vertebrae — check scan orientation/quality.")

    labels = [v["predicted_label"] for v in vert_dicts]
    print(f"[SpineNet] Detected {len(vert_dicts)} vertebrae: {labels}")

    ivd_dicts = spnt.get_ivds_from_vert_dicts(vert_dicts, volume)
    if not ivd_dicts:
        raise RuntimeError("No IVDs extracted — insufficient vertebrae detected.")

    print(f"[SpineNet] Grading {len(ivd_dicts)} IVDs …")
    grades_df = spnt.grade_ivds(ivd_dicts)

    results = []
    for level_name, row in grades_df.iterrows():
        pfirrmann = int(round(float(row.get("Pfirrmann", 1))))
        stenosis_raw = float(row.get("CentralCanalStenosis", 1))
        stenosis = _stenosis_label(stenosis_raw)

        # Derive a confidence proxy from model output spread
        # (SpineNet doesn't expose raw probabilities, so we use Pfirrmann
        #  certainty as a heuristic: grade 1 or 5 = high certainty)
        pfirrmann_conf = 0.90 if pfirrmann in (1, 5) else 0.80 if pfirrmann in (2, 4) else 0.75
        stenosis_conf = 0.90 if stenosis in ("normal", "severe") else 0.78

        results.append({
            "level": str(level_name),
            "pfirrmann_grade": pfirrmann,
            "stenosis_severity": stenosis,
            "confidence_score": round((pfirrmann_conf + stenosis_conf) / 2, 2),
            "raw": {k: float(v) for k, v in row.items()},
        })

    return results


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def analyze(
    input_path: str,
    is_dicom_folder: bool = False,
    run_segmentation: bool = False,
    seg_output_dir: Optional[str] = None,
) -> dict:
    """
    Full pipeline: load → (TotalSpineSeg) → SpineNet → JSON.

    Parameters
    ----------
    input_path:
        Path to a NIfTI file (.nii / .nii.gz) or DICOM folder.
    is_dicom_folder:
        Set True when input_path is a folder of DICOM slices.
    run_segmentation:
        Set True to run TotalSpineSeg (slow, but provides 3D mask).
    seg_output_dir:
        Where to write TotalSpineSeg output. Defaults to a temp dir.

    Returns
    -------
    dict with keys:
        findings  – list of per-disc dicts
        seg_path  – path to segmentation NIfTI (or null)
    """
    device = _get_device()
    print(f"[Pipeline] device={device}, input={input_path}")

    # Step 1 — load image
    if is_dicom_folder:
        volume, pixel_spacing = load_dicom(input_path)
    else:
        volume, pixel_spacing = load_nifti(input_path)

    print(f"[Pipeline] Volume shape={volume.shape}, pixel_spacing={pixel_spacing} mm")

    # Step 2 — TotalSpineSeg (optional)
    seg_path = None
    if run_segmentation:
        out_dir = seg_output_dir or tempfile.mkdtemp(prefix="totalspineseg_")
        seg_path = run_totalspineseg(input_path, out_dir)
        if seg_path:
            print(f"[Pipeline] Segmentation saved → {seg_path}")

    # Step 3 — SpineNet grading
    findings = run_spinenet(volume, pixel_spacing, device)

    return {"findings": findings, "seg_path": seg_path}


# ---------------------------------------------------------------------------
# CLI entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Spine MRI analysis pipeline")
    parser.add_argument("input", help="NIfTI file or DICOM folder")
    parser.add_argument("--dicom", action="store_true", help="Input is a DICOM folder")
    parser.add_argument("--segment", action="store_true", help="Also run TotalSpineSeg")
    parser.add_argument("--seg-out", default=None, help="TotalSpineSeg output directory")
    args = parser.parse_args()

    result = analyze(
        input_path=args.input,
        is_dicom_folder=args.dicom,
        run_segmentation=args.segment,
        seg_output_dir=args.seg_out,
    )

    print("\n=== Results ===")
    print(json.dumps(result, indent=2))
