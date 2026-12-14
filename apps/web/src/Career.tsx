import { useState } from "react";
import {
  averageOptions, defaultMaxAverage, eventConfig, events, nextEvent, nextOpponent,
  qualifies, rankOfPlayer, readPreviousCareer, standings, type Season,
} from "./career-season";
import type { LocalPlayer } from "./PlayerStatsBanner";

interface Props {
  profiles: LocalPlayer[];
  profileId: string;
  selectProfile: (id: string) => void;
  season?: Season;
  create: (maxAverage: number) => void;
  enter: () => void;
  skip: () => void;
  play: () => void;
  resume: boolean;
  busy: boolean;
  ready: boolean;
  error: string;
}

const prizeMoney = new Intl.NumberFormat("de-CH", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
const money = (value: number) => prizeMoney.format(value);
const roundNames: Record<number, string> = { 4: "Viertelfinale", 2: "Halbfinale", 1: "Finale" };
const resultLabels = { played: "Gespielt", skipped: "Ausgelassen", unqualified: "Nicht qualifiziert" };

export function Career({ profiles, profileId, selectProfile, season, create, enter, skip, play, resume, busy, ready, error }: Props) {
  const [maxAverage, setMaxAverage] = useState(season?.maxAverage ?? defaultMaxAverage);
  const ranking = season ? standings(season) : [];
  const event = season && nextEvent(season);
  const eligible = season && event && qualifies(season, event);
  const opponent = season && nextOpponent(season);
  const tournament = season?.tournament;
  const previous = readPreviousCareer(profileId);
  const name = (id: string) => id === profileId ? profiles.find((profile) => profile.id === id)?.name
    : season?.roster.find((entry) => entry.id === id)?.name;
  const prize = season?.earnings[profileId] ?? 0;
  const lifetimePrize = prize + (season?.history.reduce((sum, year) => sum + year.prize, 0) ?? 0);

  return (
    <section className="panel career">
      <h2>Karriere</h2>
      <label>Spielerprofil
        <select value={profileId} onChange={(event) => selectProfile(event.currentTarget.value)} disabled={busy}>
          <option value="">Profil wählen</option>
          {profiles.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {error && <p role="alert" className="offline">{error}</p>}
      {!profiles.length && <p>Erstelle im Hauptmenü unter Spieler ein lokales Profil.</p>}
      {(!season || !event) && (
        <div className="career-event">
          <label>Maximaler Gegner-Average
            <select value={maxAverage} onChange={(event) => setMaxAverage(Number(event.currentTarget.value))}>
              {averageOptions.map((average) => <option key={average} value={average}>{average}</option>)}
            </select>
          </label>
          <p>Die Einstellung gilt für diese Saison. Einzelne Aufnahmen und Match-Averages können höher ausfallen.</p>
          <button type="button" className="primary" disabled={!profileId || !ready || busy} onClick={() => create(maxAverage)}>
            {season ? `Saison ${season.number + 1} starten` : "Erste Saison starten"}
          </button>
        </div>
      )}
      {season && (
        <>
          <section>
            <h3>Saison {season.number}{!event && " abgeschlossen"}</h3>
            <p>Rang <strong>{rankOfPlayer(season)}</strong> · {money(prize)} diese Saison · {money(lifetimePrize)} Karrierepreisgeld</p>
            <p>{season.results.length}/{events.length} Turniere · Gegner-Average bis {season.maxAverage}</p>
          </section>
          {tournament && opponent && (
            <section>
              <h3>{eventConfig(tournament.id).name}</h3>
              <p>{roundNames[tournament.rounds.at(-1)?.length ?? 1]} gegen <strong>{opponent.name}</strong>
                {" · "}Average {opponent.averageMin}–{opponent.averageMax}</p>
              <button type="button" className="primary" disabled={busy || !ready} onClick={play}>
                {resume ? "Partie öffnen" : "Partie spielen"}
              </button>
              <div className="career-bracket">
                {tournament.rounds.map((round, index) => (
                  <div key={index}>
                    <h4>{roundNames[round.length]}</h4>
                    <ul>{round.map(({ first, second, winner }) => (
                      <li key={first}>{name(first)} – {name(second)}{winner && <strong> · {name(winner)} gewinnt</strong>}</li>
                    ))}</ul>
                  </div>
                ))}
              </div>
            </section>
          )}
          {!tournament && event && (
            <section className="career-event">
              <h3>{event.name}</h3>
              <p>{event.qualifyingRank
                ? `Major · Top ${event.qualifyingRank} der Saisonrangliste`
                : "Floor-Turnier · offene Teilnahme"}</p>
              <p>501 Double Out · {event.legs} {event.legs === 1 ? "Leg" : "Legs"} zum Sieg · {money(event.payout[3])} für den Sieger</p>
              {eligible ? (
                <div className="actions">
                  <button type="button" className="primary" disabled={busy} onClick={enter}>Teilnehmen</button>
                  <button type="button" disabled={busy} onClick={skip}>Auslassen</button>
                </div>
              ) : (
                <>
                  <p role="status">Mit Rang {rankOfPlayer(season)} hast du dich nicht qualifiziert.</p>
                  <button type="button" disabled={busy} onClick={skip}>Turnier simulieren und weiter</button>
                </>
              )}
            </section>
          )}
          <details open>
            <summary>Saisonkalender</summary>
            <ol>{events.map((item, index) => {
              const result = season.results[index];
              return <li key={item.id}>
                {item.name} · {item.qualifyingRank ? `Top ${item.qualifyingRank}` : "Offen"} · {money(item.payout[3])} für den Sieger
                {result ? <strong> · {resultLabels[result.status]} · Sieger {name(result.champion)} · dein Preisgeld {money(result.prize)}</strong>
                  : item.id === event?.id ? <strong> · Aktuell</strong> : null}
              </li>;
            })}</ol>
          </details>
          <section>
            <h3>Saisonrangliste</h3>
            <p>Die Qualifikation richtet sich nach dem Preisgeld dieser Saison. Bei gleichem Preisgeld haben die Bots Vorrang.</p>
            <table className="career-ranking">
              <thead><tr><th>Rang</th><th>Spieler</th><th>Preisgeld</th></tr></thead>
              <tbody>{ranking.map((entry, index) => (
                <tr key={entry.id} className={entry.id === profileId ? "career-player" : undefined}>
                  <td>{index + 1}</td><td>{name(entry.id)}{entry.id === profileId && " (du)"}</td><td>{money(entry.prize)}</td>
                </tr>
              ))}</tbody>
            </table>
          </section>
          {season.history.length > 0 && (
            <details>
              <summary>Vergangene Saisons</summary>
              {season.history.map((year) => (
                <details key={year.number}>
                  <summary>Saison {year.number} · Rang {year.rank} · {money(year.prize)} · Gegner-Average bis {year.maxAverage}</summary>
                  <ul>{year.results.map((result) => <li key={result.event}>
                    {eventConfig(result.event).name} · {resultLabels[result.status]} · Sieger {name(result.champion)} · {money(result.prize)}
                  </li>)}</ul>
                </details>
              ))}
            </details>
          )}
        </>
      )}
      {previous.length > 0 && (
        <details>
          <summary>Turniere aus der bisherigen Karriere</summary>
          <ul>{previous.map((result) => <li key={result.event}>{result.event} · Sieger {result.champion}</li>)}</ul>
        </details>
      )}
    </section>
  );
}
