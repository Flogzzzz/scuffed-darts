import { useEffect, useState } from "react";
import { DartHeatmap, type HeatPoint } from "./DartHeatmap";

interface Statistics {
  id: string;
  name: string;
  matches: number;
  wins: number;
  threeDartAverage: number;
  first9Average: number;
  checkoutPercentage: number;
  checkoutsHit: number;
  checkoutAttempts: number;
  dartsThrown: number;
  pointsScored: number;
  visits: number;
  busts: number;
  legsWon: number;
  setsWon: number;
  highestVisit: number;
  hundredPlusVisits: number | null;
  hundredPlusMatches: number;
  heatmap: HeatPoint[];
}

interface Props {
  playerId: string;
  onBack: () => void;
  onReset: () => void;
}

export function PlayerStatistics({ playerId, onBack, onReset }: Props) {
  const [stats, setStats] = useState<Statistics | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState<0 | 1 | 2>(0);
  const [resetting, setResetting] = useState(false);
  const endpoint = `/api/players/${encodeURIComponent(playerId)}/statistics`;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(endpoint, { signal: controller.signal });
        if (!response.ok) throw new Error("Spielerstatistiken konnten nicht geladen werden.");
        const data: Statistics = await response.json();
        if (!controller.signal.aborted) setStats(data);
      } catch (error) {
        if (!controller.signal.aborted) setError((error as Error).message);
      }
    }
    void load();
    return () => controller.abort();
  }, [endpoint]);

  async function resetStatistics() {
    setResetting(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "DELETE" });
      if (!response.ok) throw new Error("Statistiken konnten nicht zurückgesetzt werden.");
      setStats(await response.json());
      setConfirmation(0);
      setNotice("Statistiken zurückgesetzt.");
      onReset();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setResetting(false);
    }
  }

  const metrics = stats ? [
    { label: "Abgeschlossene Matches", value: stats.matches },
    { label: "Siege", value: stats.wins },
    { label: "First-9-Average", value: stats.first9Average.toFixed(2) },
    { label: "Checkout-Quote", value: `${stats.checkoutPercentage.toFixed(1)} % (${stats.checkoutsHit}/${stats.checkoutAttempts})` },
    { label: "100+-Aufnahmen", value: stats.hundredPlusVisits ?? (stats.matches ? "–" : 0) },
    { label: "Beste Aufnahme", value: stats.highestVisit },
    { label: "Aufnahmen", value: stats.visits },
    { label: "Darts", value: stats.dartsThrown },
    { label: "Punkte", value: stats.pointsScored },
    { label: "Legs gewonnen", value: stats.legsWon },
    { label: "Sets gewonnen", value: stats.setsWon },
    { label: "Busts", value: stats.busts },
  ] : [];

  return (
    <section className="setup panel summary-player player-statistics" aria-labelledby="player-statistics-heading">
      <button type="button" className="statistics-back" onClick={onBack} disabled={resetting}>← Statistiken</button>
      <h2 id="player-statistics-heading">{stats?.name ?? "Spielerstatistiken"}</h2>
      {!stats && !error && <p role="status">Statistiken werden geladen …</p>}
      {stats && (
        <>
          <dl>
            <div className="summary-average">
              <dt>3-Dart-Average über alle Matches</dt>
              <dd>{stats.threeDartAverage.toFixed(2)}</dd>
            </div>
            {metrics.map(({ label, value }) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
          {stats.hundredPlusMatches < stats.matches && (
            <p className="statistics-note">
              100+-Aufnahmen sind für {stats.hundredPlusMatches} von {stats.matches} Matches erfasst.
            </p>
          )}
          <DartHeatmap points={stats.heatmap ?? []} />
          {notice && <p className="online" role="status">{notice}</p>}
          {confirmation === 0 ? (
            <button
              type="button"
              className="statistics-reset"
              disabled={!stats.matches}
              onClick={() => {
                setNotice("");
                setError("");
                setConfirmation(1);
              }}
            >
              X01-Statistiken zurücksetzen
            </button>
          ) : (
            <div className="statistics-confirmation">
              <p role="status">
                {confirmation === 1
                  ? `Möchtest du die gespeicherten Statistiken von ${stats.name} zurücksetzen? Das Spielerprofil bleibt erhalten.`
                  : `Letzte Bestätigung: Statistiken von ${stats.name} endgültig löschen?`}
              </p>
              <div className="recent-visit-darts">
                {confirmation === 1 ? (
                  <button type="button" onClick={() => setConfirmation(2)}>Weiter</button>
                ) : (
                  <button type="button" className="statistics-reset" disabled={resetting} onClick={() => void resetStatistics()}>
                    {resetting ? "Wird zurückgesetzt …" : "Endgültig zurücksetzen"}
                  </button>
                )}
                <button type="button" disabled={resetting} onClick={() => {
                  setConfirmation(0);
                  setError("");
                }}>Abbrechen</button>
              </div>
            </div>
          )}
        </>
      )}
      {error && <p className="offline" role="alert">{error}</p>}
    </section>
  );
}
