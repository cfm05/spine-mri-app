export async function analyzeFile(file, isDicom = false) {
  const form = new FormData();
  form.append("file", file);
  form.append("is_dicom", isDicom ? "true" : "false");
  const res = await fetch("/analyze", { method: "POST", body: form });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Analysis failed");
  }
  return res.json();
}

export async function submitFeedback(entry) {
  const res = await fetch("/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry),
  });
  if (!res.ok) throw new Error("Feedback submission failed");
  return res.json();
}
