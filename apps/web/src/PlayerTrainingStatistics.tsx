import { useEffect, useState } from "react";

interface TrainingResult {
  variant: "121" | "random-checkout" | "around-single" | "around-multi" | "around-single-bull" | "around-multi-bull";
  sessions: number;
  totalDarts: number;
  fewestDarts: number;
  averageDarts: number;
  bestCheckout: number;
}

const labels = {
  "121": "121",
  "random-checkout": "RandomAh Checkout",
  "around-single": "Around the Cock · Single",
  "around-multi": "Around the Cock · Multi",
  "around-single-bull": "Around the Cock · Single mit Bull",
  "around-multi-bull": "Around the Cock · Multi mit Bull",
};

export function PlayerTrainingStatistics({ playerId, onBack }: { playerId: string; onBack: () => void }) {
  const [data, setData] = useState<{ name: string; results: TrainingResult[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/players/${encodeURIComponent(playerId)}/training-statistics`, { signal: controller.signal });
        if (!response.ok) throw new Error("Trainingsstatistiken konnten nicht geladen werden.");
        setData(await response.json());
      } catch (error) {
        if (!controller.signal.aborted) setError((error as Error).message);
      }
    }
    void load();
    return () => controller.abort();
  }, [playerId]);

  return (
    <section className="setup panel summary-player player-statistics" aria-labelledby="training-statistics-heading">
      <button type="button" className="statistics-back" onClick={onBack}>← Trainingsstatistiken</button>
      <h2 id="training-statistics-heading">{data?.name ?? "Trainingsstatistiken"}</h2>
      {error && <p className="offline" role="alert">{error}</p>}
      {!data && !error && <p role="status">Statistiken werden geladen …</p>}
      {data?.results.length === 0 && <p>Noch keine gespeicherten Trainings.</p>}
      {data?.results.map((result) => (
        <section key={result.variant}>
          <h3>{labels[result.variant]}</h3>
          <dl>
            <div><dt>Trainings</dt><dd>{result.sessions}</dd></div>
            <div><dt>Pfeile insgesamt</dt><dd>{result.totalDarts}</dd></div>
            {result.variant === "121" || result.variant === "random-checkout" ? (
              <div><dt>Höchstes Checkout</dt><dd>{result.bestCheckout || "–"}</dd></div>
            ) : (
              <>
                <div><dt>Wenigste Pfeile</dt><dd>{result.fewestDarts}</dd></div>
                <div><dt>Ø Pfeile pro Durchgang</dt><dd>{result.averageDarts.toFixed(1)}</dd></div>
              </>
            )}
          </dl>
        </section>
      ))}
    </section>
  );
}
