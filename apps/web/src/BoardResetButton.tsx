import { useState } from "react";

export function BoardResetButton({ apiConnected }: { apiConnected: boolean }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"sent" | "failed" | null>(null);

  async function reset() {
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/autodarts/reset", { method: "POST" });
      setStatus(response.ok ? "sent" : "failed");
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="board-reset">
      <button
        type="button"
        disabled={!apiConnected || busy}
        title="Entferne zuerst noch steckende Darts."
        onClick={() => void reset()}
      >
        {busy ? "Reset läuft …" : "Autodarts-Reset"}
      </button>
      {status === "sent" && <span className="online" role="status">Reset ausgelöst</span>}
      {status === "failed" && <span className="offline" role="alert">Reset fehlgeschlagen. Prüfe den Board Manager.</span>}
    </div>
  );
}
