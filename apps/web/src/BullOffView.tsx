import { useState } from "react";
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

export interface BullThrowCorrection {
  distance?: number | null;
  position?: DartPosition;
}

interface Props {
  state: BullOffState;
  players: { name: string }[];
  botTurn: boolean;
  apiConnected: boolean;
  onConfirm: (correction?: BullThrowCorrection) => Promise<void>;
}

function positionDart(position: DartPosition): DartHit {
  return {
    ...(dartAtPoint(position.x * rings.doubleOuter, position.y * rings.doubleOuter) ?? { segment: 0, multiplier: 0 }),
    position,
  };
}

export function BullOffView({ state, players, botTurn, apiConnected, onConfirm }: Props) {
  const [distance, setDistance] = useState("");
  const [editing, setEditing] = useState(false);
  const [position, setPosition] = useState<DartPosition | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latest = state.attempts.at(-1)?.position;
  const shownDart = position ? positionDart(position) : state.dart ?? (!editing && latest ? positionDart(latest) : undefined);
  const automaticDistance = state.dart?.position &&
    Math.hypot(state.dart.position.x, state.dart.position.y) * rings.doubleOuter;
  const selectedDistance = position && Math.hypot(position.x, position.y) * rings.doubleOuter;
  const controlsDisabled = busy || !apiConnected;
  const split = Math.ceil(players.length / 2);

  async function confirm(correction?: BullThrowCorrection) {
    setError("");
    setBusy(true);
    try {
      await onConfirm(correction);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function playerDistances(start: number, end: number) {
    return (
      <ul className="bull-distances">
        {players.slice(start, end).map(({ name }, offset) => {
          const index = start + offset;
          const active = index === state.playerIndex;
          const attempt = state.attempts.find((entry) => entry.playerIndex === index);
          const value = attempt ? attempt.distance : active ? automaticDistance : undefined;
          const label = value === null ? "Miss" : value === undefined ? "–" : `${value.toFixed(1)} mm`;
          return (
            <li className={active ? "panel player active" : "panel player"} key={index}>
              <strong>{name}</strong>
              {active && !botTurn ? (
                <button type="button" disabled={controlsDisabled} aria-pressed={editing} onClick={() => setEditing(true)}>
                  {state.dart ? `${label} · Dart korrigieren` : "Dart 1 nachtragen"}
                </button>
              ) : <span>{label}</span>}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section className="bull-off">
      <header>
        <h2>Ausbullen{state.round > 1 ? ` · Runde ${state.round}` : ""}</h2>
        <p role="status">
          {botTurn ? `${players[state.playerIndex].name} wirft auf Bull.`
            : editing ? "Wähle die genaue Position auf der Scheibe."
              : state.dart ? `${players[state.playerIndex].name}: Dart korrigieren oder entfernen.`
              : `${players[state.playerIndex].name} ist am Zug und wirft einen Dart auf Bull.`}
        </p>
        {state.round > 1 && <p>Die Spieler mit praktisch gleicher Distanz werfen erneut.</p>}
      </header>
      <div className="bull-layout">
        {playerDistances(0, split)}
        <div className="panel game-board">
          <VisitDartboard camera={!botTurn} darts={shownDart ? [shownDart] : []} disabled={controlsDisabled}
            onSelectPosition={editing && !botTurn ? setPosition : undefined}
            onEdit={state.dart && !editing && !botTurn ? () => setEditing(true) : undefined} />
        </div>
        {playerDistances(split, players.length)}
      </div>
      <div className="bull-actions">
        {!botTurn && (
          <>
            {state.dart && automaticDistance === undefined && <p>Autodarts konnte keine Distanz bestimmen.</p>}
            {editing && (
              <form onSubmit={(event) => {
                event.preventDefault();
                if (distance.trim()) void confirm({ distance: Number(distance) });
              }}>
                {selectedDistance !== null && <p>Ausgewählt: <strong>{selectedDistance.toFixed(1)} mm zur Bullmitte</strong></p>}
                <label>
                  Distanz zur Bullmitte in mm
                  <input type="number" min={0} max={250} step="0.1" value={distance} onChange={(event) => setDistance(event.target.value)} />
                </label>
                <div className="recent-visit-darts">
                  <button type="button" className="primary" disabled={controlsDisabled || !position} onClick={() => { if (position) void confirm({ position }); }}>Position übernehmen</button>
                  <button type="submit" disabled={controlsDisabled || !distance.trim()}>Distanz übernehmen</button>
                  <button type="button" disabled={controlsDisabled} onClick={() => void confirm({ distance: null })}>Miss</button>
                  <button type="button" disabled={busy} onClick={() => { setEditing(false); setPosition(null); setDistance(""); }}>Abbrechen</button>
                </div>
              </form>
            )}
            {!editing && automaticDistance !== undefined && (
              <button type="button" disabled={controlsDisabled} onClick={() => void confirm()}>Dart entfernt, Wurf übernehmen</button>
            )}
          </>
        )}
        {error && <p className="offline" role="alert">{error}</p>}
      </div>
    </section>
  );
}
