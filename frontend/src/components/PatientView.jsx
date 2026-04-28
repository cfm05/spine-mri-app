import { useEffect, useRef, useState } from "react";

const ANTHROPIC_KEY = import.meta.env.VITE_ANTHROPIC_API_KEY;
const MODEL = "claude-haiku-4-5-20251001";

function buildSystemPrompt(findings) {
  const summary = findings
    .map(
      (f) =>
        `${f.level}: Pfirrmann grade ${f.pfirrmann_grade}, stenosis ${f.stenosis_severity}${f.raw?.Herniation ? ", possible herniation" : ""}`
    )
    .join("; ");
  return `You are a compassionate medical assistant explaining spine MRI results in plain language to a patient.
The AI analysis found: ${summary}.
Explain findings clearly without alarming jargon. When asked questions, be helpful but remind the patient their doctor has the final word.`;
}

async function streamExplanation(findings, onChunk, signal) {
  const systemPrompt = buildSystemPrompt(findings);
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "prompt-caching-2024-07-31",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 600,
      stream: true,
      system: [{ type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: "Please explain my spine MRI results in simple language." }],
    }),
  });
  if (!res.ok) throw new Error(await res.text());
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      try {
        const evt = JSON.parse(line.slice(6));
        if (evt.type === "content_block_delta" && evt.delta?.text) onChunk(evt.delta.text);
      } catch {}
    }
  }
}

async function sendChatMessage(messages, systemPrompt, onChunk, signal) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "prompt-caching-2024-07-31",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 400,
      stream: true,
      system: [{ type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } }],
      messages,
    }),
  });
  if (!res.ok) throw new Error(await res.text());
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      try {
        const evt = JSON.parse(line.slice(6));
        if (evt.type === "content_block_delta" && evt.delta?.text) onChunk(evt.delta.text);
      } catch {}
    }
  }
}

export default function PatientView({ findings }) {
  const [explanation, setExplanation] = useState("");
  const [loadingExpl, setLoadingExpl] = useState(false);
  const [chatHistory, setChatHistory] = useState([]);
  const [input, setInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef();

  useEffect(() => {
    if (!findings.length || !ANTHROPIC_KEY) return;
    setExplanation("");
    setLoadingExpl(true);
    const ctrl = new AbortController();
    streamExplanation(findings, (chunk) => setExplanation((p) => p + chunk), ctrl.signal)
      .catch((e) => {
        if (e.name !== "AbortError") setExplanation("Could not load explanation.");
      })
      .finally(() => setLoadingExpl(false));
    return () => ctrl.abort();
  }, [findings]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory]);

  async function sendChat() {
    if (!input.trim() || chatLoading) return;
    const userMsg = { role: "user", content: input.trim() };
    const newHistory = [...chatHistory, userMsg];
    setChatHistory([...newHistory, { role: "assistant", content: "" }]);
    setInput("");
    setChatLoading(true);
    const sysPrompt = buildSystemPrompt(findings);
    let assistantText = "";
    try {
      await sendChatMessage(newHistory, sysPrompt, (chunk) => {
        assistantText += chunk;
        setChatHistory((h) => [
          ...h.slice(0, -1),
          { role: "assistant", content: assistantText },
        ]);
      }, new AbortController().signal);
    } catch {
      setChatHistory((h) => [
        ...h.slice(0, -1),
        { role: "assistant", content: "Sorry, something went wrong. Please try again." },
      ]);
    } finally {
      setChatLoading(false);
    }
  }

  if (!ANTHROPIC_KEY) {
    return (
      <div className="patient-view">
        <p className="warn">
          Set <code>VITE_ANTHROPIC_API_KEY</code> in <code>frontend/.env</code> to enable patient explanations.
        </p>
      </div>
    );
  }

  return (
    <div className="patient-view">
      <h3>MRI Results — Plain Language</h3>
      {loadingExpl && !explanation && (
        <p className="loading-text">
          <span className="scan-ring" />
          Generating explanation…
        </p>
      )}
      {explanation && <div className="explanation">{explanation}</div>}

      <h4>Ask a Question</h4>
      <div className="chat-box">
        {chatHistory.map((m, i) => (
          <div key={i} className={`chat-msg chat-${m.role}`}>
            <strong>{m.role === "user" ? "You" : "AI Assistant"}</strong>
            {m.content}
          </div>
        ))}
        <div ref={chatEndRef} />
      </div>
      <div className="chat-input-row">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendChat()}
          placeholder="Ask about your results…"
          disabled={chatLoading}
        />
        <button className="btn btn-primary" onClick={sendChat} disabled={chatLoading || !input.trim()}>
          {chatLoading ? "…" : "Send"}
        </button>
      </div>
    </div>
  );
}
