import { useState } from "react";
import { submitFeedback } from "../api";

const GRADES = [1, 2, 3, 4, 5];
const SEVERITIES = ["normal", "mild", "moderate", "severe"];

export default function DoctorView({ findings, scanId, onSelectLevel }) {
  const [statuses, setStatuses] = useState({});
  const [edits, setEdits] = useState({});
  const [saving, setSaving] = useState({});

  function toggleEdit(level) {
    setEdits((prev) => ({
      ...prev,
      [level]: prev[level]
        ? undefined
        : {
            pfirrmann: findings.find((f) => f.level === level).pfirrmann_grade,
            stenosis: findings.find((f) => f.level === level).stenosis_severity,
          },
    }));
  }

  async function handleAccept(finding) {
    setSaving((s) => ({ ...s, [finding.level]: true }));
    await submitFeedback({
      scan_id: scanId,
      level: finding.level,
      original_pfirrmann_grade: finding.pfirrmann_grade,
      corrected_pfirrmann_grade: finding.pfirrmann_grade,
      original_stenosis_severity: finding.stenosis_severity,
      corrected_stenosis_severity: finding.stenosis_severity,
      accepted: true,
    });
    setStatuses((s) => ({ ...s, [finding.level]: "accepted" }));
    setSaving((s) => ({ ...s, [finding.level]: false }));
  }

  async function handleSaveCorrection(finding) {
    const edit = edits[finding.level];
    if (!edit) return;
    setSaving((s) => ({ ...s, [finding.level]: true }));
    await submitFeedback({
      scan_id: scanId,
      level: finding.level,
      original_pfirrmann_grade: finding.pfirrmann_grade,
      corrected_pfirrmann_grade: edit.pfirrmann,
      original_stenosis_severity: finding.stenosis_severity,
      corrected_stenosis_severity: edit.stenosis,
      accepted: false,
    });
    setStatuses((s) => ({ ...s, [finding.level]: "corrected" }));
    setEdits((e) => ({ ...e, [finding.level]: undefined }));
    setSaving((s) => ({ ...s, [finding.level]: false }));
  }

  return (
    <div className="doctor-view">
      <table className="findings-table">
        <thead>
          <tr>
            <th>Level</th>
            <th>Pfirrmann</th>
            <th>Stenosis</th>
            <th>Confidence</th>
            <th>Herniation</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {findings.map((f) => {
            const edit = edits[f.level];
            const status = statuses[f.level];
            return (
              <tr
                key={f.level}
                className={status ? `status-${status}` : ""}
                onClick={() => onSelectLevel(f.level)}
              >
                <td><strong style={{ fontFamily: "var(--mono)", color: "var(--text-bright)" }}>{f.level}</strong></td>
                <td>
                  {edit ? (
                    <select
                      value={edit.pfirrmann}
                      onChange={(e) =>
                        setEdits((prev) => ({
                          ...prev,
                          [f.level]: { ...edit, pfirrmann: Number(e.target.value) },
                        }))
                      }
                    >
                      {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  ) : f.pfirrmann_grade}
                </td>
                <td>
                  {edit ? (
                    <select
                      value={edit.stenosis}
                      onChange={(e) =>
                        setEdits((prev) => ({
                          ...prev,
                          [f.level]: { ...edit, stenosis: e.target.value },
                        }))
                      }
                    >
                      {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  ) : (
                    <span className={`badge badge-${f.stenosis_severity}`}>{f.stenosis_severity}</span>
                  )}
                </td>
                <td>{(f.confidence_score * 100).toFixed(0)}%</td>
                <td>{f.raw?.Herniation ? "Yes" : "—"}</td>
                <td onClick={(e) => e.stopPropagation()}>
                  {status ? (
                    <span className={`badge badge-${status}`}>{status}</span>
                  ) : edit ? (
                    <span style={{ display: "flex", gap: 5 }}>
                      <button className="btn-inline" disabled={saving[f.level]} onClick={() => handleSaveCorrection(f)}>Save</button>
                      <button className="btn-inline" onClick={() => toggleEdit(f.level)}>Cancel</button>
                    </span>
                  ) : (
                    <span style={{ display: "flex", gap: 5 }}>
                      <button className="btn-inline" disabled={saving[f.level]} onClick={() => handleAccept(f)}>Accept</button>
                      <button className="btn-inline" onClick={() => toggleEdit(f.level)}>Correct</button>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
