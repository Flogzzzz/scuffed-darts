export function ScoreCelebration({ score }: { score: number }) {
  const color = score <= 140
    ? `color-mix(in srgb, var(--score-medium) ${(score - 100) * 2.5}%, var(--score-low))`
    : `color-mix(in srgb, var(--score-high) ${(score - 140) * 2.5}%, var(--score-medium))`;

  return (
    <div className="score-flash" style={{ color }}>
      <span className="score-flourish" aria-hidden="true" />
      <output aria-label={`${score} Punkte`}>{score}</output>
      <span className="score-flourish" aria-hidden="true" />
    </div>
  );
}
