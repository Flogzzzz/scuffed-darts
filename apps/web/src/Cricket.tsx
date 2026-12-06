import { useState } from "react";
import { BoardControls } from "./BoardControls";
import { DartFields } from "./DartFields";
import { VisitDartboard } from "./VisitDartboard";
import type { DartHit } from "./dartboard";

const targets = [20, 19, 18, 17, 16, 15, 25] as const;

export interface CricketState {
  matchId: string;
  visitIndex: number;
  visitPoints: number;
  players: { name: string; points: number; marks: Record<typeof targets[number], number> }[];
  activePlayerIndex: number;
  winnerIndex: number | null;
  darts: DartHit[];
  finished: boolean;
  completed: boolean;
}

interface Props {
  state: CricketState | null;
  profiles: { id: string; name: string }[];
  apiConnected: boolean;
  onStart: (names: [string, string]) => Promise<void>;
  onStop: (matchId: string) => Promise<void>;
  onEditDart: (index: number, dart: DartHit | null) => void;
}

export function Cricket({ state, profiles, apiConnected, onStart, onStop, onEditDart }: Props) {
  const [selections, setSelections] = useState(["", ""]);
  const [guestNames, setGuestNames] = useState(["", ""]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function playerName(index: number) {
    return profiles.find((profile) => profile.id === selections[index])?.name
      ?? (guestNames[index].trim() || state?.players[index].name || `Spieler ${index + 1}`);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={state && !state.finished ? "training-session game-layout" : "training-session"}>
      {state && !state.finished && (
        <div className="panel game-board"><VisitDartboard darts={state.darts} disabled={!apiConnected} onEdit={onEditDart} /></div>
      )}
      <div className="game-scoring">
      {state && (
        <section className="panel training-score">
          <h2>Cricket</h2>
          <p className="status" role="status">{!state.finished || state.winnerIndex === null
            ? `${state.players[state.activePlayerIndex].name} ist am Zug`
            : `${state.players[state.winnerIndex].name} gewinnt`}</p>
          <table className="cricket-table" aria-label="Cricket-Spielstand">
            <thead>
              <tr>
                <th scope="col">Ziel</th>
                {state.players.map((player, index) => (
                  <th scope="col" key={index} className={!state.finished && index === state.activePlayerIndex ? "cricket-active" : undefined}>
                    <span>{player.name}</span>
                    <strong>{player.points}</strong>
                    <small>Punkte</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {targets.map((target) => (
                <tr key={target}>
                  <th scope="row">{target === 25 ? "Bull" : target}</th>
                  {state.players.map((player, index) => (
                    <td key={index} className={player.marks[target] === 3 ? "cricket-closed" : undefined}>
                      {player.marks[target] === 3 ? "Zu" : `${player.marks[target]} / 3`}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {state && !state.finished ? (
        <section className="visit panel">
          <div className="visit-heading">
            <h3>Aktuelle Aufnahme</h3>
            <BoardControls apiConnected={apiConnected} />
          </div>
          <DartFields darts={state.darts} checkout={[]} completed={state.completed} disabled={!apiConnected} onEdit={onEditDart} />
          {state.completed && <p className="status" role="status">Bitte Darts entfernen</p>}
          <div className="actions">
            <button type="button" disabled={!apiConnected || busy} onClick={() => void run(() => onStop(state.matchId))}>Spiel beenden</button>
          </div>
        </section>
      ) : (
        <form className="setup panel" onSubmit={(event) => {
          event.preventDefault();
          void run(() => onStart([playerName(0), playerName(1)]));
        }}>
          {!state && <h2>Cricket</h2>}
          <p>Schliesse 15 bis 20 und Bull mit je drei Marken. Weitere Treffer bringen Punkte, solange das Ziel beim Gegner offen ist. Wer alle Ziele geschlossen hat und mindestens gleich viele Punkte wie der Gegner hat, gewinnt.</p>
          <div className="setup-grid">
            {selections.map((selected, index) => {
              const hasProfile = profiles.some((profile) => profile.id === selected);
              return (
                <div key={index}>
                  <label>
                    Spieler {index + 1}
                    <select value={hasProfile ? selected : ""} disabled={busy} onChange={(event) => {
                      const id = event.target.value;
                      setSelections((previous) => previous.map((value, slot) => slot === index ? id : value));
                    }}>
                      <option value="">Gast</option>
                      {profiles.map((profile) => (
                        <option key={profile.id} value={profile.id} disabled={selections[1 - index] === profile.id}>
                          {profile.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!hasProfile && (
                    <label>
                      Gastname
                      <input value={guestNames[index]} placeholder={state?.players[index].name ?? `Spieler ${index + 1}`} maxLength={60} disabled={busy} onChange={(event) => {
                        const name = event.target.value;
                        setGuestNames((previous) => previous.map((value, slot) => slot === index ? name : value));
                      }} />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          <div className="actions">
            <button className="primary" disabled={!apiConnected || busy}>{state ? "Neues Spiel" : "Cricket starten"}</button>
          </div>
        </form>
      )}
      {error && <p className="offline" role="alert">{error}</p>}
      </div>
    </div>
  );
}
