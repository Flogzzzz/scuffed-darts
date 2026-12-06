import { useState } from "react";
import { IconButton } from "./IconButton";

type BoardAction = "start" | "reset" | "stop";
const actionLabels = { start: "Start", reset: "Reset", stop: "Stopp" };
const actionControls = [
  { action: "start", icon: "▶", label: "Autodarts starten" },
  { action: "reset", icon: "↻", label: "Autodarts zurücksetzen", tooltip: "Autodarts zurücksetzen · Darts zuerst entfernen" },
  { action: "stop", icon: "■", label: "Autodarts stoppen" },
] as const;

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
    <div className="board-controls" role="group" aria-label="Board-Steuerung">
      {actionControls.map((control) => (
        <IconButton key={control.action} icon={control.icon}
          label={busy === control.action ? `${actionLabels[control.action]} läuft …` : control.label}
          tooltip={"tooltip" in control ? control.tooltip : undefined}
          aria-busy={busy === control.action}
          disabled={!apiConnected || busy !== null} onClick={() => void send(control.action)} />
      ))}
      {feedback && (
        <span className={feedback.failed ? "offline" : "online"} role={feedback.failed ? "alert" : "status"}>{feedback.text}</span>
      )}
    </div>
  );
}
