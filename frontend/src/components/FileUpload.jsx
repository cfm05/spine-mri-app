import { useRef, useState } from "react";

export default function FileUpload({ onAnalyze, onDemo, loading }) {
  const inputRef = useRef();
  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState(null);

  function handleFile(file) {
    if (!file) return;
    setFileName(file.name);
    const isDicom = file.name.endsWith(".zip") || !file.name.includes(".");
    onAnalyze(file, isDicom);
  }

  return (
    <div
      className={`upload-zone ${dragOver ? "drag-over" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        handleFile(e.dataTransfer.files[0]);
      }}
      onClick={() => !loading && inputRef.current.click()}
    >
      <span className="corner corner-tl" />
      <span className="corner corner-tr" />
      <span className="corner corner-bl" />
      <span className="corner corner-br" />

      <input
        ref={inputRef}
        type="file"
        accept=".nii,.nii.gz,.gz,.zip"
        style={{ display: "none" }}
        onChange={(e) => handleFile(e.target.files[0])}
      />

      {loading ? (
        <div className="upload-scanning">
          <div className="scan-ring" />
          Analyzing scan — this may take 30–60s on CPU
        </div>
      ) : fileName ? (
        <div className="upload-success">
          <span className="check">✓</span>
          {fileName}
          <span style={{ opacity: 0.45, fontSize: "0.65rem", letterSpacing: "0.1em" }}>
            — click to upload another
          </span>
        </div>
      ) : (
        <>
          <span className="upload-icon">⊕</span>
          <p className="upload-label">Drop a NIfTI (.nii.gz) or zipped DICOM here</p>
          <p className="upload-sub">or click to browse</p>
          <div className="upload-actions" onClick={(e) => e.stopPropagation()}>
            <button className="btn btn-primary" onClick={() => inputRef.current.click()}>
              Upload Scan
            </button>
            <button className="btn btn-demo" onClick={onDemo}>
              Load Demo
            </button>
          </div>
        </>
      )}
    </div>
  );
}
