import { useState } from "react";
import { DartHeatmap, type HeatPoint } from "./DartHeatmap";
import { scoringRates, type MatchStatistics } from "./MatchSummary";
import type { DartHit } from "./dartboard";

interface Visit {
  playerId: number;
  darts: DartHit[];
}

interface Props {
  players: { id: number; name: string; statistics: MatchStatistics }[];
  history: Visit[];
  currentVisit?: Visit;
}

export function LiveMatchStatistics({ players, history, currentVisit }: Props) {
  const [open, setOpen] = useState(false);
  const [playerId, setPlayerId] = useState(players[0]?.id);
  const player = players.find((item) => item.id === playerId);
  const points = new Map<string, HeatPoint>();
  if (open && player) {
    for (const visit of currentVisit ? [...history, currentVisit] : history) {
      if (visit.playerId !== player.id) continue;
      for (const dart of visit.darts) {
        if (!dart.position) continue;
        const x = Math.round(dart.position.x * 32) / 32;
        const y = Math.round(dart.position.y * 32) / 32;
        const key = `${x}:${y}`;
        const point = points.get(key);
        if (point) point.count++;
        else points.set(key, { x, y, count: 1 });
      }
    }
  }
  const rates = player && scoringRates(player.statistics);

  return (
    <details className="panel live-match-statistics" onToggle={(event) => setOpen(event.currentTarget.open)} onClick={(event) => {
      if (event.target instanceof Element && !event.target.closest("summary, label, select, option, button, a")) {
        event.currentTarget.open = !event.currentTarget.open;
      }
    }}>
      <summary>Matchstatistiken und Heatmap</summary>
      {open && rates && (
        <>
          <label>
            Spieler
            <select value={playerId} onChange={(event) => setPlayerId(Number(event.target.value))}>
              {players.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <p>3-Dart-Average {rates.average.toFixed(2)} · First 9 {rates.first9.toFixed(2)} · Checkout {rates.checkoutPercentage.toFixed(1)} %</p>
          <DartHeatmap points={[...points.values()]} />
        </>
      )}
    </details>
  );
}
