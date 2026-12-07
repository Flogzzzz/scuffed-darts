import { useEffect, useRef, useState } from "react";
import type { RenderCorrectionBoard } from "./dart-correction-context";
import {
  dartAtBoardPointer, dartName, drawBoard, sameDart, type DartHit,
} from "./dartboard";

interface Props {
  dartIndex: number;
  expected: DartHit | null;
  canSave: boolean;
  saving: boolean;
  error: string;
  onConfirm: (dart: DartHit) => void;
  onCancel: () => void;
  renderBoard?: RenderCorrectionBoard;
}

export function DartCorrectionEditor({ dartIndex, expected, canSave, saving, error, onConfirm, onCancel, renderBoard }: Props) {
  const [selection, setSelection] = useState<DartHit | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const inline = Boolean(renderBoard);

  useEffect(() => heading.current?.focus({ preventScroll: inline }), [inline]);
  useEffect(() => {
    if (canvas.current) drawBoard(canvas.current, selection);
  }, [selection]);

  return (
    <section className={renderBoard ? "dart-correction dart-correction-inline" : "panel dart-correction"} aria-labelledby="dart-correction-title">
      {renderBoard?.(selection, setSelection)}
      <h3 id="dart-correction-title" ref={heading} tabIndex={-1}>Dart {dartIndex + 1} {expected ? "korrigieren" : "nachtragen"}</h3>
      <p>Wähle das richtige Feld auf der Dartscheibe.</p>
      <dl className="correction-values">
        <div><dt>Erkannt</dt><dd>{expected ? dartName(expected) : "Kein Treffer"}</dd></div>
        <div><dt>Ausgewählt</dt><dd aria-live="polite">{selection ? dartName(selection) : "–"}</dd></div>
      </dl>
      {!renderBoard && (
          <canvas
            className="correction-board"
            ref={canvas}
            width={808}
            height={808}
            role="img"
            aria-label="Dartscheibe zur Trefferauswahl. Das Auswahlfeld darunter ist per Tastatur bedienbar."
            onClick={(event) => {
              const hit = dartAtBoardPointer(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
              if (hit && !saving) setSelection(hit);
            }}
          />
      )}
      <div className="correction-options">
        <button
          type="button"
          aria-pressed={selection?.multiplier === 0}
          disabled={saving}
          onClick={() => setSelection({ segment: 0, multiplier: 0 })}
        >
          Miss
        </button>
        <label>
          Feld per Liste wählen
          <select
            disabled={saving}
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
      {error && <p className="offline" role="alert">{error}</p>}
      <div className="recent-visit-darts">
            <button type="button" className="primary" disabled={!canSave || saving || !selection ||
              Boolean(expected && sameDart(selection, expected) && !selection.position)}
          onClick={() => { if (selection) onConfirm(selection); }}>
          {saving ? "Speichert …" : "Änderung bestätigen"}
        </button>
        <button type="button" disabled={saving} onClick={onCancel}>Abbrechen</button>
      </div>
    </section>
  );
}
