import { useState } from "react";
import { BoardResetButton } from "./BoardResetButton";
import type { TrainingPlayer } from "./AroundTheCock";
import { dartName, type DartHit } from "./dartboard";

type CheckpointMode = "none" | "full" | "light";

export interface Training121State {
  target: number;
  visits: number;
  visitsLeft: number;
  checkpointMode: CheckpointMode;
  checkpoint: number | null;
  notice: "checkpoint" | "advanced" | "lightReset" | "failed" | null;
}

interface Props {
  training?: Training121State;
  visit?: { darts: DartHit[]; total: number; bust: boolean; checkout: boolean; completed: boolean };
  remaining?: number;
  checkout: DartHit[];
  apiConnected: boolean;
  profiles: TrainingPlayer[];
  onStart: (visits: number, checkpointMode: CheckpointMode, playerId: string) => Promise<void>;
  onStop: () => Promise<void>;
  onEditDart: (index: number, dart: DartHit) => void;
}

const checkpointNames: Record<CheckpointMode, string> = {
  none: "Ohne Checkpoint",
  full: "Full-Checkpoint",
  light: "Light-Checkpoint",
};

function trainingNotice(training: Training121State) {
  switch (training.notice) {
    case "checkpoint": return `Checkpoint gespeichert. Weiter geht’s mit ${training.target}.`;
    case "advanced": return `Checkout geschafft. Nächstes Ziel: ${training.target}.`;
    case "lightReset": return "Checkout in der letzten Aufnahme. Zurück auf 121.";
    case "failed": return training.checkpoint === null
      ? "Keine Aufnahmen mehr. Zurück auf 121."
      : `Keine Aufnahmen mehr. Zurück zum Checkpoint ${training.checkpoint}.`;
    default: return null;
  }
}

export function Training121({ training, visit, remaining, checkout, apiConnected, profiles, onStart, onStop, onEditDart }: Props) {
  const [visits, setVisits] = useState(3);
  const [mode, setMode] = useState<CheckpointMode>("full");
  const [playerId, setPlayerId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!training || !visit) {
    return (
      <form className="setup panel" onSubmit={(event) => {
        event.preventDefault();
        void run(() => onStart(visits, mode, playerId));
      }}>
        <h2>121-Training</h2>
        <p>Starte bei 121 und checke jedes Ziel mit Double Out aus.</p>
        <div className="setup-grid">
          <label>
            Aufnahmen pro Ziel
            <select value={visits} onChange={(event) => setVisits(Number(event.target.value))}>
              {[1, 2, 3, 4, 5].map((count) => <option key={count}>{count}</option>)}
            </select>
          </label>
          <label>
            Checkpoint
            <select value={mode} onChange={(event) => setMode(event.target.value as CheckpointMode)}>
              {Object.entries(checkpointNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Spieler
            <select value={playerId} onChange={(event) => setPlayerId(event.target.value)}>
              <option value="">Gast</option>
              {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
            </select>
          </label>
        </div>
        <p className="training-rules">
          {mode === "full"
            ? "Nach jedem Checkout wird das nächste Ziel als Checkpoint gespeichert."
            : mode === "light"
              ? "Ein Checkout speichert das nächste Ziel, wenn du noch eine Aufnahme übrig hättest. Ein Checkout in der letzten Aufnahme setzt das Ziel auf 121 zurück."
              : "Wenn die Aufnahmen für ein Ziel aufgebraucht sind, beginnst du wieder bei 121."}
        </p>
        {error && <p className="offline" role="alert">{error}</p>}
        <div className="actions">
          <button className="primary" disabled={!apiConnected || busy}>Training starten</button>
        </div>
      </form>
    );
  }

  const notice = trainingNotice(training);
  return (
    <div className="training-session">
      <section className="panel training-score" aria-labelledby="training-heading">
        <h2 id="training-heading">121-Training</h2>
        <dl className="training-details">
          <div><dt>Ziel</dt><dd>{training.target}</dd></div>
          <div><dt>Aufnahmen übrig</dt><dd>{training.visitsLeft} / {training.visits}</dd></div>
          <div><dt>{checkpointNames[training.checkpointMode]}</dt><dd>{training.checkpoint ?? "–"}</dd></div>
        </dl>
        <div className="score">{remaining}</div>
        <div className="training-rest">Restpunkte</div>
        {notice && <p className="status" role="status">{notice}</p>}
      </section>

      <section className="visit panel">
        <div className="visit-heading">
          <h3>Aktuelle Aufnahme</h3>
          <BoardResetButton apiConnected={apiConnected} />
        </div>
        <div className="darts">
          {[0, 1, 2].map((index) => {
            const dart = visit.darts[index];
            const hint = !visit.completed && checkout[index - visit.darts.length];
            const label = <small>DART {index + 1}</small>;
            return dart ? (
              <button className="dart dart-edit" type="button" key={index} disabled={!apiConnected || busy} onClick={() => onEditDart(index, dart)}>
                {label}<strong>{dartName(dart)}</strong>
              </button>
            ) : (
              <div className="dart" key={index}>
                {label}<strong className={hint ? "checkout-hint" : undefined}>{hint ? dartName(hint) : "–"}</strong>
              </div>
            );
          })}
        </div>
        <div className="visit-total"><span>Aufnahmepunkte</span><strong>{visit.total}</strong></div>
        {visit.completed && (
          <div className={`status${visit.bust ? " warning" : ""}`}>
            {visit.bust ? "Bust · Bitte Darts entfernen" : visit.checkout ? "Checkout · Bitte Darts entfernen" : "Bitte Darts entfernen"}
          </div>
        )}
      </section>
      {error && <p className="offline" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" disabled={!apiConnected || busy} onClick={() => void run(onStop)}>Training beenden</button>
      </div>
    </div>
  );
}
