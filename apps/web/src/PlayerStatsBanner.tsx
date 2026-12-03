export interface LocalPlayer {
  id: string;
  name: string;
  matches: number;
  wins: number;
  threeDartAverage: number;
  first9Average: number;
  checkoutPercentage: number;
}

interface Props {
  players: LocalPlayer[];
  loaded: boolean;
  error: string;
  onPlayer: (id: string) => void;
  onCreatePlayer: () => void;
}

export function PlayerStatsBanner({ players, loaded, error, onPlayer, onCreatePlayer }: Props) {
  return (
    <section className="panel stats-banner" aria-labelledby="stats-banner-title">
      <h2 id="stats-banner-title">X01-Spielerstatistiken</h2>
      {players.length > 0 ? (
        <ul className="stats-banner-grid">
          {players.map((player) => (
            <li key={player.id} className="stats-banner-player">
              <button type="button" className="stats-banner-name" onClick={() => onPlayer(player.id)}>
                {player.name}
              </button>
              <dl className="stats-banner-metrics">
                <div>
                  <dt>3-Dart-Average</dt>
                  <dd>{player.matches ? player.threeDartAverage.toFixed(2) : "–"}</dd>
                </div>
                <div>
                  <dt>First-9-Average</dt>
                  <dd>{player.matches ? player.first9Average.toFixed(2) : "–"}</dd>
                </div>
                <div>
                  <dt>Checkout-Quote</dt>
                  <dd>{player.matches ? `${player.checkoutPercentage.toFixed(1)} %` : "–"}</dd>
                </div>
              </dl>
              <span>{player.matches ? `${player.matches} Matches · ${player.wins} Siege` : "Noch keine abgeschlossenen Matches"}</span>
            </li>
          ))}
        </ul>
      ) : error ? (
        <p role="status">{error}</p>
      ) : loaded ? (
        <button type="button" onClick={onCreatePlayer}>Spieler erstellen</button>
      ) : (
        <p role="status">Spielerstatistiken werden geladen …</p>
      )}
    </section>
  );
}
