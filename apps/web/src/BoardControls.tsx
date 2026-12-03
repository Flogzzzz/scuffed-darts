import { useState } from "react";

type BoardAction = "start" | "reset" | "stop";
const actionLabels = { start: "Start", reset: "Reset", stop: "Stopp" };

export function BoardControls({ apiConnected }: { apiConnected: boolean }) {
  const [busy, setBusy] = useState<BoardAction | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; failed: boolean } | null>(null);

  async function send(action: BoardAction) {
    const label = actionLabels[action];
    setBusy(action);
    setFeedback(null);
    try {
      const response = await fetch(`/api/autodarts/${action}`, { method: "POST" });
      if (!response.ok) throw new Error();
      const text = action === "start" && response.status === 200
        ? "Autodarts läuft bereits."
        : `${label} ausgelöst.`;
      setFeedback({ text, failed: false });
    } catch {
      setFeedback({ text: `${label} fehlgeschlagen. Prüfe den Board Manager.`, failed: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="board-controls">
      <button type="button" disabled={!apiConnected || busy !== null} onClick={() => void send("start")}>
        {busy === "start" ? "Start läuft …" : "Autodarts-Start"}
      </button>
      <button
        type="button"
        disabled={!apiConnected || busy !== null}
        title="Entferne zuerst noch steckende Darts."
        onClick={() => void send("reset")}
      >
        {busy === "reset" ? "Reset läuft …" : "Autodarts-Reset"}
      </button>
      <button type="button" disabled={!apiConnected || busy !== null} onClick={() => void send("stop")}>
        {busy === "stop" ? "Stopp läuft …" : "Autodarts-Stopp"}
      </button>
      {feedback && (
        <span className={feedback.failed ? "offline" : "online"} role={feedback.failed ? "alert" : "status"}>{feedback.text}</span>
      )}
    </div>
  );
}
