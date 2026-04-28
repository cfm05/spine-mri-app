"""
Spine MRI FastAPI backend.

Endpoints:
  POST /analyze  — upload MRI file, run pipeline, return findings JSON
  POST /feedback — append doctor correction to feedback_log.json
  GET  /health   — liveness check
"""
import json
import os
import sys
import tempfile
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# Add SpineNet to path
sys.path.insert(0, str(Path(__file__).parent.parent / "models" / "SpineNet"))

from pipeline import analyze

app = FastAPI(title="Spine MRI Diagnostic API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

FEEDBACK_LOG = Path(__file__).parent.parent / "feedback_logs" / "feedback_log.json"
FEEDBACK_LOG.parent.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

@app.get("/health")
def health():
    return {"status": "ok", "timestamp": datetime.now(timezone.utc).isoformat()}


# ---------------------------------------------------------------------------
# Analyze
# ---------------------------------------------------------------------------

@app.post("/analyze")
async def analyze_scan(
    file: UploadFile = File(...),
    is_dicom: bool = Form(False),
    run_segmentation: bool = Form(False),
):
    """
    Accept a NIfTI (.nii / .nii.gz) upload or a zipped DICOM folder.
    Returns per-disc grading JSON.
    """
    filename = file.filename or "input.nii.gz"
    if filename.lower().endswith(".nii.gz"):
        suffix = ".nii.gz"
    elif filename.lower().endswith(".nii"):
        suffix = ".nii"
    elif filename.lower().endswith(".zip"):
        suffix = ".zip"
    else:
        suffix = ".nii.gz"

    tmp_dir = Path(tempfile.mkdtemp(prefix="spine_upload_"))
    try:
        # Save upload to temp file
        upload_path = tmp_dir / f"input{suffix}"
        with open(upload_path, "wb") as f:
            shutil.copyfileobj(file.file, f)

        # Handle zip → extract to folder for DICOM mode
        scan_path = str(upload_path)
        dicom_mode = is_dicom
        if suffix == ".zip":
            import zipfile
            dicom_dir = tmp_dir / "dicom"
            dicom_dir.mkdir()
            with zipfile.ZipFile(upload_path) as zf:
                zf.extractall(dicom_dir)
            scan_path = str(dicom_dir)
            dicom_mode = True

        result = analyze(
            input_path=scan_path,
            is_dicom_folder=dicom_mode,
            run_segmentation=run_segmentation,
        )
        return result

    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


# ---------------------------------------------------------------------------
# Feedback
# ---------------------------------------------------------------------------

class FeedbackItem(BaseModel):
    scan_id: str
    level: str
    original_pfirrmann_grade: int
    corrected_pfirrmann_grade: int
    original_stenosis_severity: str
    corrected_stenosis_severity: str
    doctor_notes: Optional[str] = None
    accepted: bool


@app.post("/feedback")
def submit_feedback(item: FeedbackItem):
    """Append a doctor correction to the feedback log."""
    entry = item.model_dump()
    entry["timestamp"] = datetime.now(timezone.utc).isoformat()

    existing = []
    if FEEDBACK_LOG.exists():
        with open(FEEDBACK_LOG) as f:
            try:
                existing = json.load(f)
            except json.JSONDecodeError:
                existing = []

    existing.append(entry)
    with open(FEEDBACK_LOG, "w") as f:
        json.dump(existing, f, indent=2)

    return {"status": "logged", "total_entries": len(existing)}


# ---------------------------------------------------------------------------
# Dev server entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
