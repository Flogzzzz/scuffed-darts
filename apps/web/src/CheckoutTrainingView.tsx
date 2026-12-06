import type { ReactNode } from "react";
import { BoardControls } from "./BoardControls";
import { DartFields } from "./DartFields";
import { VisitDartboard } from "./VisitDartboard";
import type { DartHit } from "./dartboard";

export interface CheckoutVisit {
  darts: DartHit[];
  total: number;
  bust: boolean;
  checkout: boolean;
  completed: boolean;
}

interface Props {
  title: string;
  target: number;
  visits: number;
  visitsLeft: number;
  details: ReactNode;
  notice: string | null;
  visit: CheckoutVisit;
  remaining?: number;
  checkout: DartHit[];
  apiConnected: boolean;
  busy: boolean;
  error: string;
  onStop: () => void;
  onEditDart: (index: number, dart: DartHit | null) => void;
}

export function CheckoutTrainingView({
  title, target, visits, visitsLeft, details, notice, visit, remaining, checkout,
  apiConnected, busy, error, onStop, onEditDart,
}: Props) {
  return (
    <div className="training-session game-layout">
      <div className="panel game-board"><VisitDartboard darts={visit.darts} disabled={!apiConnected || busy} onEdit={onEditDart} /></div>
      <div className="game-scoring">
      <section className="panel training-score" aria-labelledby="training-heading">
        <h2 id="training-heading">{title}</h2>
        <dl className="training-details">
          <div><dt>Ziel</dt><dd>{target}</dd></div>
          <div><dt>Aufnahmen übrig</dt><dd>{visitsLeft} / {visits}</dd></div>
          {details}
        </dl>
        <div className="score">{remaining}</div>
        <div className="training-rest">Restpunkte</div>
        {notice && <p className="status" role="status">{notice}</p>}
      </section>

      <section className="visit panel">
        <div className="visit-heading">
          <h3>Aktuelle Aufnahme</h3>
          <BoardControls apiConnected={apiConnected} />
        </div>
        <DartFields darts={visit.darts} checkout={checkout} completed={visit.completed} disabled={!apiConnected || busy} onEdit={onEditDart} />
        <div className="visit-total"><span>Aufnahmepunkte</span><strong>{visit.total}</strong></div>
        {visit.completed && (
          <div className={`status${visit.bust ? " warning" : ""}`}>
            {visit.bust ? "Bust · Bitte Darts entfernen" : visit.checkout ? "Checkout · Bitte Darts entfernen" : "Bitte Darts entfernen"}
          </div>
        )}
      </section>
      {error && <p className="offline" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" disabled={!apiConnected || busy} onClick={onStop}>Training beenden</button>
      </div>
      </div>
    </div>
  );
}
