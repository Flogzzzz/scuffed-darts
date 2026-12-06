import { useState } from "react";
import { BoardControls } from "./BoardControls";
import { DartFields } from "./DartFields";
import { VisitDartboard } from "./VisitDartboard";
import type { DartHit } from "./dartboard";

export type AroundMode = "single" | "multi";
export type TrainingPlayer = { id: string; name: string };

export interface AroundState {
  matchId?: string;
  visitIndex: number;
  mode: AroundMode;
  playerName: string;
  target: number | "bull" | null;
  bull: boolean;
  dartsThrown: number;
  darts: DartHit[];
  completed: boolean;
  finished: boolean;
}

interface Props {
  state: AroundState | null;
  profiles: TrainingPlayer[];
  apiConnected: boolean;
  onStart: (mode: AroundMode, playerId: string, bull: boolean) => Promise<void>;
  onStop: () => Promise<void>;
  onEditDart: (index: number, dart: DartHit | null) => void;
}

export function AroundTheCock({ state, profiles, apiConnected, onStart, onStop, onEditDart }: Props) {
  const [mode, setMode] = useState<AroundMode>("single");
  const [playerId, setPlayerId] = useState("");
  const [bull, setBull] = useState(state?.bull ?? false);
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

  if (!state || state.finished) {
    return (
      <form className="setup panel" onSubmit={(event) => {
        event.preventDefault();
        void run(() => onStart(mode, playerId, bull));
      }}>
        <h2>Around the Cock</h2>
        {state?.finished && (
          <div className="status" role="status">{state.playerName} · {state.dartsThrown} Pfeile · {state.mode === "single" ? "Single" : "Multi"}{state.bull && " · mit Bull"}</div>
        )}
        <p>Triff die Ziele von 1 bis 20. Jeder geworfene Pfeil zählt für das Ergebnis.</p>
        <div className="setup-grid">
          <label>
            Modus
            <select value={mode} onChange={(event) => setMode(event.target.value as AroundMode)}>
              <option value="single">Single</option>
              <option value="multi">Multi</option>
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
        <label className="training-checkbox">
          <input type="checkbox" checked={bull} onChange={(event) => setBull(event.target.checked)} />
          Bull aktivieren
        </label>
        <p className="training-rules">
          {mode === "single"
            ? "Single, Double und Triple im Zielfeld führen jeweils zum nächsten Segment."
            : "Single, Double und Triple im Zielfeld gehen 1, 2 oder 3 Ziele weiter."}
          {bull && " Nach dem Zahlenbereich zählen Single oder Double Bull als letzter Treffer."}
        </p>
        {error && <p className="offline" role="alert">{error}</p>}
        <div className="actions">
          <button className="primary" disabled={!apiConnected || busy}>{state ? "Erneut starten" : "Training starten"}</button>
        </div>
      </form>
    );
  }

  return (
    <div className="training-session game-layout">
      <div className="panel game-board"><VisitDartboard darts={state.darts} disabled={!apiConnected} onEdit={onEditDart} /></div>
      <div className="game-scoring">
      <section className="panel training-score">
        <h2>Around the Cock</h2>
        <dl className="training-details">
          <div><dt>Spieler</dt><dd>{state.playerName}</dd></div>
          <div><dt>Modus</dt><dd>{state.mode === "single" ? "Single" : "Multi"}{state.bull && " · mit Bull"}</dd></div>
          <div><dt>Pfeile</dt><dd>{state.dartsThrown}</dd></div>
        </dl>
        <div className="score">{state.target === null ? "✓" : state.target === "bull" ? "Bull" : state.target}</div>
        <div className="training-rest">{state.target === null ? "Geschafft" : "Nächstes Ziel"}</div>
      </section>
      <section className="visit panel">
        <div className="visit-heading">
          <h3>Aktuelle Aufnahme</h3>
          <BoardControls apiConnected={apiConnected} />
        </div>
        <DartFields darts={state.darts} checkout={[]} completed={state.completed} disabled={!apiConnected} onEdit={onEditDart} />
        {state.completed && <p className="status">Bitte Darts entfernen</p>}
      </section>
      {error && <p className="offline" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" disabled={!apiConnected || busy} onClick={() => void run(onStop)}>Training beenden</button>
      </div>
      </div>
    </div>
  );
}
