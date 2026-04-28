import { useState } from "react";
import { analyzeFile } from "./api";
import { SAMPLE_DATA } from "./sampleData";
import FileUpload from "./components/FileUpload";
import SpineViewer from "./components/SpineViewer";
import DoctorView from "./components/DoctorView";
import PatientView from "./components/PatientView";
import "./App.css";

export default function App() {
  const [mode, setMode] = useState("doctor");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [isDemo, setIsDemo] = useState(false);
  const [selectedLevel, setSelectedLevel] = useState(null);
  const [scanId] = useState(() => crypto.randomUUID());

  async function handleAnalyze(file, isDicom) {
    setLoading(true);
    setError(null);
    setResult(null);
    setIsDemo(false);
    try {
      const data = await analyzeFile(file, isDicom);
      setResult(data);
      if (data.findings?.length) setSelectedLevel(data.findings[0].level);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function handleDemo() {
    setError(null);
    setResult(SAMPLE_DATA);
    setIsDemo(true);
    setSelectedLevel(SAMPLE_DATA.findings[0].level);
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-logo">
          <div className="logo-dot" />
          <h1>SpineScan AI</h1>
        </div>
        <span className="tagline">AI-powered lumbar MRI analysis</span>
        <div className="mode-toggle">
          <button
            className={mode === "doctor" ? "active" : ""}
            onClick={() => setMode("doctor")}
          >
            Physician
          </button>
          <button
            className={mode === "patient" ? "active" : ""}
            onClick={() => setMode("patient")}
          >
            Patient
          </button>
        </div>
      </header>

      <main className="app-main">
        <FileUpload onAnalyze={handleAnalyze} onDemo={handleDemo} loading={loading} />

        {error && (
          <div className="error-banner">
            <span className="error-label">Error</span>
            {error}
          </div>
        )}

        {result && (
          <div className="results-grid">
            <section>
              <div className="panel">
                <div className="panel-header">
                  <span className="panel-title">3D Spine Model</span>
                  {isDemo && <span className="panel-demo-badge">Demo</span>}
                </div>
                <SpineViewer
                  findings={result.findings}
                  selectedLevel={selectedLevel}
                  onSelectLevel={setSelectedLevel}
                />
              </div>
            </section>

            <section>
              <div className="panel">
                <div className="panel-header">
                  <span className="panel-title">
                    {mode === "doctor" ? "Findings — Physician Review" : "Patient Summary"}
                  </span>
                  {isDemo && <span className="panel-demo-badge">Demo</span>}
                </div>
                {mode === "doctor" ? (
                  <DoctorView
                    findings={result.findings}
                    scanId={scanId}
                    onSelectLevel={setSelectedLevel}
                  />
                ) : (
                  <PatientView findings={result.findings} />
                )}
              </div>
            </section>
          </div>
        )}

        {!result && !loading && (
          <div className="empty-state">
            <p className="empty-label">Ready for analysis</p>
            <p className="empty-sub">Upload a lumbar MRI scan to begin</p>
          </div>
        )}
      </main>

      <footer className="app-footer">
        For research use only — not a medical device
      </footer>
    </div>
  );
}
