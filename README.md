# SpineScan AI

AI-powered lumbar MRI diagnostic web application.

## What it does

- Accepts lumbar MRI scans (NIfTI or DICOM format)
- Runs SpineNet to detect vertebrae (T10–S1) and grade each intervertebral disc
- Returns per-disc: Pfirrmann grade, stenosis severity, confidence score, herniation flag
- Optionally runs TotalSpineSeg for 3D segmentation (slow on CPU — disabled by default)
- **Doctor view**: findings table with accept/reject feedback loop
- **Patient view**: plain-language explanation + AI chat powered by Claude

## Project structure

```
spine-mri-app/
├── backend/
│   ├── main.py          # FastAPI server
│   └── pipeline.py      # TotalSpineSeg → SpineNet chain
├── frontend/
│   └── src/
│       ├── App.jsx
│       ├── api.js
│       └── components/
│           ├── FileUpload.jsx
│           ├── SpineViewer.jsx   # Three.js 3D spine
│           ├── DoctorView.jsx
│           └── PatientView.jsx   # Claude API chat
├── models/
│   └── SpineNet/                 # cloned from rwindsor1/SpineNet
├── sample_data/
│   └── spinenet_example/         # real T2 lumbar DICOM scan
├── feedback_logs/
│   └── feedback_log.json         # doctor corrections
└── venv/                         # Python 3.13 virtual environment
```

## Prerequisites

- Python 3.13 (already installed via `/usr/local/bin/python3`)
- Node.js 18+ (install via `brew install node`)
- Anthropic API key (for patient view)

## Setup

### 1. Python environment

```bash
cd spine-mri-app
python3 -m venv venv
source venv/bin/activate
pip install fastapi uvicorn nibabel pydicom SimpleITK numpy scipy torch torchvision \
    totalspineseg nnunetv2 anthropic python-multipart matplotlib opencv-python shapely
```

### 2. SpineNet weights

```bash
PYTHONPATH=models/SpineNet python -c "import spinenet; spinenet.download_weights(verbose=True)"
```

This downloads ~535 MB of pretrained weights to `models/SpineNet/spinenet/weights/`.

### 3. Frontend

```bash
cd frontend
npm install
```

Create `frontend/.env`:
```
VITE_ANTHROPIC_API_KEY=sk-ant-...
```

> The patient view calls the Claude API directly from the browser.
> For production, proxy this through your backend to protect the key.

## Running

Open two terminal tabs from the project root:

**Tab 1 — Backend:**
```bash
source venv/bin/activate
PYTHONPATH=models/SpineNet:backend uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

**Tab 2 — Frontend:**
```bash
cd frontend
npm run dev
```

Open **http://localhost:5173** in your browser.

## Usage

1. Upload a lumbar MRI scan:
   - NIfTI: `.nii` or `.nii.gz` file
   - DICOM: zip your DICOM folder and upload the `.zip`
2. Analysis runs on your CPU (30–60 seconds on M1)
3. The 3D spine viewer colors each disc by Pfirrmann grade:
   - Green = grade 1–2 (normal)
   - Yellow = grade 3 (mild degeneration)
   - Orange = grade 4 (moderate)
   - Red = grade 5 (severe)
4. Click a disc to highlight it and see details
5. **Doctor view**: accept or correct each finding; corrections are saved to `feedback_logs/feedback_log.json`
6. **Patient view**: plain-language explanation + Q&A chat (requires `VITE_ANTHROPIC_API_KEY`)

## API endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Liveness check |
| `POST` | `/analyze` | Upload MRI → get findings JSON |
| `POST` | `/feedback` | Submit doctor correction |

### `/analyze` form fields

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `file` | file | required | NIfTI or zipped DICOM |
| `is_dicom` | bool | `false` | True for DICOM input |
| `run_segmentation` | bool | `false` | Also run TotalSpineSeg |

### `/feedback` JSON body

```json
{
  "scan_id": "uuid",
  "level": "L4-L5",
  "original_pfirrmann_grade": 4,
  "corrected_pfirrmann_grade": 3,
  "original_stenosis_severity": "moderate",
  "corrected_stenosis_severity": "mild",
  "doctor_notes": "optional free text",
  "accepted": false
}
```

## Sample data

A real T2 lumbar DICOM scan (from Radiopaedia via SpineNet's example dataset) is included at `sample_data/spinenet_example/t2_lumbar_scan_2/`. To test the pipeline directly:

```bash
source venv/bin/activate
PYTHONPATH=models/SpineNet:backend python backend/pipeline.py \
    sample_data/spinenet_example/t2_lumbar_scan_2 --dicom
```

## Known limitations

- SpineNet is validated on T2 sagittal lumbar scans; other sequences may give poor results
- TotalSpineSeg segmentation is disabled by default (pass `--segment` flag or `run_segmentation=true`)
- Confidence scores are heuristic (SpineNet doesn't expose raw probabilities)
- For production use, proxy the Anthropic API key through the backend

## Disclaimer

For research use only. Not a medical device. Not for clinical diagnosis.

SpineNet is subject to its own [terms of access](https://github.com/rwindsor1/SpineNet/blob/main/LICENCE.md).
