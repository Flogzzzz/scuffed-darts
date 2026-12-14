import { canEnter, eventConfig, events, nextOpponent, standings, type CareerEventId, type Season } from "./career-season";
import type { LocalPlayer } from "./PlayerStatsBanner";

interface Props {
  profiles: LocalPlayer[];
  profileId: string;
  selectProfile: (id: string) => void;
  season?: Season;
  create: () => void;
  enter: (id: CareerEventId) => void;
  play: () => void;
  resume: boolean;
  busy: boolean;
  ready: boolean;
  error: string;
}

export function Career({ profiles, profileId, selectProfile, season, create, enter, play, resume, busy, ready, error }: Props) {
  const profile = profiles.find(({ id }) => id === profileId);
  const ranking = season ? standings(season) : [];
  const rank = ranking.findIndex(({ id }) => id === profileId) + 1;
  const opponent = season && nextOpponent(season);
  const tournament = season?.tournament;
  const name = (id: string) => id === profileId ? profile?.name : season?.roster.find((entry) => entry.id === id)?.name;
  const roundNames = ["Viertelfinale", "Halbfinale", "Finale"];
  const title = season?.results.find(({ event }) => event === "final");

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
      {!season && <button type="button" className="primary" disabled={!profile || !ready || busy} onClick={create}>Erste Saison starten</button>}
      {season && (
        <>
          {title ? <p role="status">Saison beendet. Saisonsieger: <strong>{name(title.champion)}</strong></p>
            : season.played.length === 3 && !tournament && rank > 8
              ? <p role="status">Saison beendet auf Rang {rank}. Die besten acht haben sich für das Finale qualifiziert.</p>
              : <p>Ziel der Saison sind die besten acht und die Qualifikation fürs Finale. Dein Rang <strong>{rank}</strong></p>}
          {tournament && opponent && (
            <section>
              <h3>{eventConfig(tournament.id).name}</h3>
              <p>{roundNames[tournament.rounds.length - 1]} gegen <strong>{opponent.name}</strong></p>
              <button type="button" className="primary" disabled={busy || !ready} onClick={play}>
                {resume ? "Partie öffnen" : "Partie spielen"}
              </button>
              <div className="career-bracket">
                {tournament.rounds.map((round, index) => (
                  <div key={index}>
                    <h4>{roundNames[index]}</h4>
                    <ul>{round.map(({ first, second, winner }) => (
                      <li key={first}>{name(first)} – {name(second)}{winner && <strong> · {name(winner)} gewinnt</strong>}</li>
                    ))}</ul>
                  </div>
                ))}
              </div>
            </section>
          )}
          {!tournament && !title && (
            <div className="career-events">
              {events.filter(({ id }) => canEnter(season, id)).map((event) => (
                <div key={event.id} className="career-event">
                  <h3>{event.name}</h3>
                  <p>{event.description}</p>
                  <p>501 Double Out · {event.legs} {event.legs === 1 ? "Leg" : "Legs"} zum Sieg</p>
                  <button type="button" disabled={busy} onClick={() => enter(event.id)}>Teilnehmen</button>
                </div>
              ))}
            </div>
          )}
          {season.results.length > 0 && (
            <section>
              <h3>Turnierergebnisse</h3>
              <ul>{season.results.map((result) => <li key={result.event}>
                {eventConfig(result.event).name} · Sieger {name(result.champion)} · +{result.playerPoints} Punkte
              </li>)}</ul>
            </section>
          )}
          <section>
            <h3>Saisonrangliste</h3>
            <table className="career-ranking">
              <thead><tr><th>Rang</th><th>Spieler</th><th>Punkte</th></tr></thead>
              <tbody>{ranking.map((entry, index) => (
                <tr key={entry.id} className={entry.id === profileId ? "career-player" : undefined}>
                  <td>{index + 1}</td><td>{name(entry.id)}{entry.id === profileId && " (du)"}</td><td>{entry.points}</td>
                </tr>
              ))}</tbody>
            </table>
          </section>
        </>
      )}
    </section>
  );
}
