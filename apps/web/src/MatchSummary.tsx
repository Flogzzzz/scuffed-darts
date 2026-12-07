export interface MatchStatistics {
  dartsThrown: number;
  pointsScored: number;
  first9Darts: number;
  first9Points: number;
  checkoutAttempts: number;
  checkoutsHit: number;
  visits: number;
  highestVisit: number;
  busts: number;
  legsWon: number;
  setsWon: number;
}

export function scoringRates(stats: MatchStatistics) {
  return {
    average: stats.dartsThrown ? (stats.pointsScored / stats.dartsThrown) * 3 : 0,
    first9: stats.first9Darts ? (stats.first9Points / stats.first9Darts) * 3 : 0,
    checkoutPercentage: stats.checkoutAttempts ? (stats.checkoutsHit / stats.checkoutAttempts) * 100 : 0,
  };
}

interface MatchSummaryProps {
  players: { id: number; name: string; statistics: MatchStatistics }[];
  winnerId: number | null;
  doubleOut: boolean;
  history: { playerId: number; total: number; checkout: boolean }[];
}

export function MatchSummary({ players, winnerId, history, doubleOut }: MatchSummaryProps) {
  const winner = players.find((player) => player.id === winnerId);

  return (
    <section className="match-summary" aria-labelledby="match-summary-heading">
      <header className="match-summary-heading">
        <h2 id="match-summary-heading">Matchübersicht</h2>
        {winner && <p>{winner.name} gewinnt!</p>}
        {winner && doubleOut && <p className="score checkout-zero" aria-label="Double Out · 0 Restpunkte">0</p>}
      </header>
      <div className="summary-players">
        {players.map((player) => {
          const stats = player.statistics;
          const { average, first9, checkoutPercentage } = scoringRates(stats);
          const visits = history.filter((visit) => visit.playerId === player.id);
          const highestCheckout = visits.reduce(
            (highest, visit) => visit.checkout ? Math.max(highest, visit.total) : highest,
            0
          );
          const maximums = visits.filter((visit) => visit.total === 180).length;
          const metrics = [
            { label: "Legs gewonnen", value: stats.legsWon },
            { label: "Sets gewonnen", value: stats.setsWon },
            { label: "First-9-Average", value: first9.toFixed(2) },
            { label: "Beste Aufnahme", value: stats.highestVisit },
            { label: "Höchstes Checkout", value: highestCheckout || "–" },
            { label: "Checkout-Quote", value: `${checkoutPercentage.toFixed(1)} % (${stats.checkoutsHit}/${stats.checkoutAttempts})` },
            { label: "Darts", value: stats.dartsThrown },
            { label: "Aufnahmen", value: stats.visits },
            { label: "180er", value: maximums },
            { label: "Busts", value: stats.busts },
          ];

          return (
            <article key={player.id} className={`panel summary-player${player.id === winnerId ? " summary-winner" : ""}`}>
              <h3>{player.name}</h3>
              <dl>
                <div className="summary-average">
                  <dt>3-Dart-Average</dt>
                  <dd>{average.toFixed(2)}</dd>
                </div>
                {metrics.map(({ label, value }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </article>
          );
        })}
      </div>
    </section>
  );
}
