import { useState, type ReactNode } from "react";
import type { TrainingPlayer } from "./AroundTheCock";
import { CheckoutTrainingView, type CheckoutVisit } from "./CheckoutTrainingView";
import type { DartHit } from "./dartboard";

const ranges = [
  { id: "easy", label: "Easy", bounds: "2–60" },
  { id: "medium", label: "Medium", bounds: "60–100" },
  { id: "tonPlus", label: "TonPlus", bounds: "100–140" },
  { id: "highFinish", label: "HighFinish", bounds: "140–170" },
  { id: "allFinishes", label: "AllFinishes", bounds: "2–170" },
] as const;

type CheckoutRange = typeof ranges[number]["id"];

export interface RandomCheckoutResult {
  cleared: number;
  failed: number;
}

export interface RandomCheckoutState extends RandomCheckoutResult {
  target: number;
  visits: number;
  visitsLeft: number;
  notice: "cleared" | "failed" | null;
}

interface Props {
  celebration?: ReactNode;
  training?: RandomCheckoutState;
  result: RandomCheckoutResult | null;
  visit?: CheckoutVisit;
  remaining?: number;
  checkout: DartHit[];
  apiConnected: boolean;
  profiles: TrainingPlayer[];
  onStart: (visits: number, ranges: CheckoutRange[], playerId: string) => Promise<void>;
  onStop: () => Promise<void>;
  onEditDart: (index: number, dart: DartHit | null) => void;
}

export function RandomCheckout({ training, result, visit, remaining, checkout, apiConnected, profiles, onStart, onStop, onEditDart, celebration }: Props) {
  const [visits, setVisits] = useState(3);
  const [selected, setSelected] = useState<CheckoutRange[]>(["allFinishes"]);
  const [playerId, setPlayerId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function toggle(range: CheckoutRange, checked: boolean) {
    setSelected((current) => {
      if (!checked) return current.filter((item) => item !== range);
      if (range === "allFinishes") return [range];
      return [...current.filter((item) => item !== "allFinishes"), range];
    });
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (training && visit) {
    const notice = training.notice === "cleared" ? `Checkout geschafft. Nächstes Ziel: ${training.target}.`
      : training.notice === "failed" ? `Aufnahmen aufgebraucht. Nächstes Ziel: ${training.target}.`
        : null;
    return (
      <CheckoutTrainingView
        celebration={celebration}
        title="RandomAh Checkout"
        target={training.target}
        visits={training.visits}
        visitsLeft={training.visitsLeft}
        details={<FinishCounts result={training} />}
        notice={notice}
        visit={visit}
        remaining={remaining}
        checkout={checkout}
        apiConnected={apiConnected}
        busy={busy}
        error={error}
        onStop={() => void run(onStop)}
        onEditDart={onEditDart}
      />
    );
  }

  return (
    <form className="setup panel" onSubmit={(event) => {
      event.preventDefault();
      if (selected.length) void run(() => onStart(visits, selected, playerId));
    }}>
      <h2>RandomAh Checkout</h2>
      {result && (
        <section className="panel checkout-result" aria-labelledby="checkout-result-title">
          <h3 id="checkout-result-title">Training beendet</h3>
          <dl className="training-details"><FinishCounts result={result} /></dl>
        </section>
      )}
      <div className="setup-grid">
        <label>
          Aufnahmen pro Ziel
          <select value={visits} onChange={(event) => setVisits(Number(event.target.value))}>
            {[1, 2, 3, 4, 5].map((count) => <option key={count}>{count}</option>)}
          </select>
        </label>
        <label>
          Spieler
          <select value={playerId} onChange={(event) => setPlayerId(event.target.value)}>
            <option value="">Gast</option>
            {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="checkout-ranges">
        <legend>Schwierigkeitsbereiche</legend>
        {ranges.map((range) => (
          <label className="training-checkbox" key={range.id}>
            <input type="checkbox" checked={selected.includes(range.id)} onChange={(event) => toggle(range.id, event.target.checked)} />
            <span className="checkout-range-label">
              <strong>{range.label}</strong>
              <small>{range.bounds} Punkte</small>
            </span>
          </label>
        ))}
      </fieldset>
      {error && <p className="offline" role="alert">{error}</p>}
      <div className="actions">
        <button className="primary" disabled={!apiConnected || busy || selected.length === 0}>{result ? "Neues Training starten" : "Training starten"}</button>
      </div>
    </form>
  );
}

function FinishCounts({ result }: { result: RandomCheckoutResult }) {
  return (
    <>
      <div><dt>Finishes geschafft</dt><dd>{result.cleared}</dd></div>
      <div><dt>Finishes nicht geschafft</dt><dd>{result.failed}</dd></div>
    </>
  );
}
