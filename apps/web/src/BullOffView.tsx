import { useState } from "react";
import { BoardControls } from "./BoardControls";
import { VisitDartboard } from "./VisitDartboard";
import { dartAtPoint, rings, type DartHit, type DartPosition } from "./dartboard";

export interface BullOffState {
  round: number;
  visitIndex: number;
  playerIndex: number;
  winnerIndex: number | null;
  dart: DartHit | null;
  attempts: { playerIndex: number; distance: number | null; position?: DartPosition }[];
}

interface Props {
  state: BullOffState;
  players: { name: string }[];
  botTurn: boolean;
  apiConnected: boolean;
  onConfirm: (distance?: number | null) => Promise<void>;
}

export function BullOffView({ state, players, botTurn, apiConnected, onConfirm }: Props) {
  const [distance, setDistance] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latest = state.attempts.at(-1)?.position;
  const latestDart = latest && {
    ...(dartAtPoint(latest.x * rings.doubleOuter, latest.y * rings.doubleOuter) ?? { segment: 0, multiplier: 0 }),
    position: latest,
  };
  const shownDart = state.dart ?? latestDart;
  const automaticDistance = state.dart?.position &&
    Math.hypot(state.dart.position.x, state.dart.position.y) * rings.doubleOuter;

  async function confirm(value?: number | null) {
    setError("");
    setBusy(true);
    try {
      await onConfirm(value);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="game-layout">
      <div className="panel game-board">
        <VisitDartboard darts={shownDart ? [shownDart] : []} disabled />
      </div>
      <section className="panel game-scoring">
        <div className="visit-heading">
          <h2>Ausbullen{state.round > 1 ? ` · Runde ${state.round}` : ""}</h2>
          <BoardControls apiConnected={apiConnected} />
        </div>
        <p role="status">
          {botTurn ? `${players[state.playerIndex].name} wirft auf Bull.`
            : state.dart ? `${players[state.playerIndex].name}: Bitte Dart entfernen.`
              : `${players[state.playerIndex].name} ist am Zug und wirft einen Dart auf Bull.`}
        </p>
        {state.round > 1 && <p>Die Spieler mit praktisch gleicher Distanz werfen erneut.</p>}
        {state.attempts.length > 0 && (
          <ul>
            {state.attempts.map((attempt) => (
              <li key={attempt.playerIndex}>{players[attempt.playerIndex].name} · {attempt.distance === null
                ? "Miss" : `${attempt.distance.toFixed(1)} mm zur Mitte`}</li>
            ))}
          </ul>
        )}
        {!botTurn && (
          <>
            {automaticDistance !== undefined && <p>Gemessene Distanz: <strong>{automaticDistance.toFixed(1)} mm</strong></p>}
            {state.dart && automaticDistance === undefined && <p>Autodarts konnte keine Distanz bestimmen.</p>}
            <details>
              <summary>Wurf nachtragen oder Distanz korrigieren</summary>
              <form onSubmit={(event) => {
                event.preventDefault();
                if (distance.trim()) void confirm(Number(distance));
              }}>
                <label>
                  Distanz zur Bullmitte in mm
                  <input type="number" min={0} max={250} step="0.1" value={distance} onChange={(event) => setDistance(event.target.value)} />
                </label>
                <div className="recent-visit-darts">
                  <button type="submit" disabled={busy || !apiConnected || !distance.trim()}>Distanz übernehmen</button>
                  <button type="button" disabled={busy || !apiConnected} onClick={() => void confirm(null)}>Miss</button>
                </div>
              </form>
            </details>
            {automaticDistance !== undefined && (
              <div className="actions">
                <button type="button" disabled={busy || !apiConnected} onClick={() => void confirm()}>Dart entfernt, Wurf übernehmen</button>
              </div>
            )}
          </>
        )}
        {error && <p className="offline" role="alert">{error}</p>}
      </section>
    </div>
  );
}
