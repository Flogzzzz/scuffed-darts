import { useEffect, useRef } from "react";
import { boardRadius, drawBoard, rings, type DartPosition } from "./dartboard";

export interface HeatPoint extends DartPosition {
  count: number;
}

export function DartHeatmap({ points }: { points: HeatPoint[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const count = points.reduce((total, point) => total + point.count, 0);
  useEffect(() => {
    const board = canvas.current;
    if (!board) return;
    drawBoard(board, null);
    const ctx = board.getContext("2d");
    if (!ctx) return;

    const maxCount = points.reduce((max, point) => Math.max(max, point.count), 1);
    const radius = 10;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, boardRadius - 3, 0, 2 * Math.PI);
    ctx.clip();
    for (const point of points) {
      const x = point.x * rings.doubleOuter;
      const y = point.y * rings.doubleOuter;
      const strength = 0.28 + 0.65 * point.count / maxCount;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, `rgba(255, 237, 128, ${strength})`);
      gradient.addColorStop(0.42, `rgba(255, 100, 30, ${strength * 0.85})`);
      gradient.addColorStop(1, "rgba(255, 50, 15, 0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    }
    ctx.restore();
  }, [points]);

  return (
    <figure className="hit-heatmap">
      <figcaption>Treffer-Heatmap · {count} Darts mit Position</figcaption>
      {count > 0 ? <canvas ref={canvas} width={808} height={808} role="img" aria-label="Verteilung der gemessenen Treffer auf der Dartscheibe" />
        : <p>Für diese Auswahl sind keine Trefferpositionen erfasst.</p>}
    </figure>
  );
}
