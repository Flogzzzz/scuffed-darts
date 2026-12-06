import { useEffect, useRef, useState } from "react";
import {
  boardRadius, dartAtPoint, dartName, drawBoard, sameDart, type DartHit,
} from "./dartboard";

interface Props {
  dartIndex: number;
  expected: DartHit | null;
  canSave: boolean;
  saving: boolean;
  error: string;
  onConfirm: (dart: DartHit) => void;
  onCancel: () => void;
}

export function DartCorrectionEditor({ dartIndex, expected, canSave, saving, error, onConfirm, onCancel }: Props) {
  const [selection, setSelection] = useState<DartHit | null>(null);
  const [confirming, setConfirming] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (canvas.current) drawBoard(canvas.current, selection);
  }, [selection, confirming]);
  useEffect(() => {
    if (confirming) confirmButton.current?.focus();
  }, [confirming]);

  return (
    <section className="panel dart-correction" aria-labelledby="dart-correction-title">
      <h3 id="dart-correction-title" ref={heading} tabIndex={-1}>Dart {dartIndex + 1} {expected ? "korrigieren" : "nachtragen"}</h3>
      <dl className="correction-values">
        <div><dt>Erkannt</dt><dd>{expected ? dartName(expected) : "Kein Treffer"}</dd></div>
        <div><dt>Ausgewählt</dt><dd aria-live="polite">{selection ? dartName(selection) : "–"}</dd></div>
      </dl>
      {confirming && selection ? (
        <div className="correction-confirm">
          <p>{expected
            ? <><strong>{dartName(expected)}</strong> durch <strong>{dartName(selection)}</strong> ersetzen?</>
            : <><strong>{dartName(selection)}</strong> als Treffer nachtragen?</>}</p>
          {error && <p className="offline" role="alert">{error}</p>}
          <div className="recent-visit-darts">
            <button type="button" className="primary" ref={confirmButton} disabled={!canSave || saving} onClick={() => onConfirm(selection)}>
              {saving ? "Speichert …" : "Änderung bestätigen"}
            </button>
            <button type="button" disabled={saving} onClick={() => setConfirming(false)}>Zurück zur Auswahl</button>
          </div>
        </div>
      ) : (
        <>
          <canvas
            className="correction-board"
            ref={canvas}
            width={808}
            height={808}
            role="img"
            aria-label="Dartscheibe zur Trefferauswahl. Das Auswahlfeld darunter ist per Tastatur bedienbar."
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              const x = ((event.clientX - bounds.left) / bounds.width * 2 - 1) * boardRadius;
              const y = ((event.clientY - bounds.top) / bounds.height * 2 - 1) * boardRadius;
              const hit = dartAtPoint(x, y);
              if (hit) setSelection(hit);
            }}
          />
          <div className="correction-options">
            <button
              type="button"
              aria-pressed={selection?.multiplier === 0}
              onClick={() => setSelection({ segment: 0, multiplier: 0 })}
            >
              Miss
            </button>
            <label>
              Feld per Liste wählen
              <select
                value={selection ? `${selection.segment}:${selection.multiplier}` : ""}
                onChange={(event) => {
                  const [segment, multiplier] = event.target.value.split(":").map(Number);
                  setSelection(event.target.value ? { segment, multiplier } : null);
                }}
              >
                <option value="">Treffer auswählen</option>
                <option value="0:0">Miss</option>
                <option value="25:1">Single Bull (25)</option>
                <option value="25:2">Double Bull (50)</option>
                {["Single", "Double", "Triple"].map((type, index) => (
                  <optgroup label={type} key={type}>
                    {Array.from({ length: 20 }, (_, i) => i + 1).map((segment) => (
                      <option key={segment} value={`${segment}:${index + 1}`}>{type} {segment}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>
          <div className="recent-visit-darts">
            <button type="button" className="primary" disabled={!selection || Boolean(expected && sameDart(selection, expected))} onClick={() => setConfirming(true)}>
              Weiter
            </button>
            <button type="button" onClick={onCancel}>Abbrechen</button>
          </div>
        </>
      )}
    </section>
  );
}
