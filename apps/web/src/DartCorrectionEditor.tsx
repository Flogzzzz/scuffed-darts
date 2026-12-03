import { useEffect, useRef, useState } from "react";
import {
  boardRadius, dartAtPoint, dartName, rings, sameDart, sectorAngle, segmentOrder, type DartHit,
} from "./dartboard";

function drawBoard(canvas: HTMLCanvasElement, selection: DartHit | null) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const ctx = context;

  const center = canvas.width / 2;
  const scale = center / boardRadius;
  ctx.setTransform(scale, 0, 0, scale, center, center);
  ctx.clearRect(-boardRadius, -boardRadius, 2 * boardRadius, 2 * boardRadius);

  function fill(color: string, selected = false) {
    ctx.fillStyle = selected ? "#e9b44c" : color;
    ctx.fill();
    ctx.strokeStyle = "#171c23";
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(0, 0, boardRadius - 3, 0, 2 * Math.PI);
  fill("#161c25");

  segmentOrder.forEach((segment, index) => {
    const middle = index * sectorAngle - Math.PI / 2;
    const start = middle - sectorAngle / 2;
    const end = middle + sectorAngle / 2;
    const single = index % 2 ? "#e9d6aa" : "#242830";
    const ring = index % 2 ? "#13765c" : "#aa3442";
    const bands = [
      { inner: rings.singleBull, outer: rings.tripleInner, multiplier: 1, color: single },
      { inner: rings.tripleInner, outer: rings.tripleOuter, multiplier: 3, color: ring },
      { inner: rings.tripleOuter, outer: rings.doubleInner, multiplier: 1, color: single },
      { inner: rings.doubleInner, outer: rings.doubleOuter, multiplier: 2, color: ring },
    ];
    for (const { inner, outer, multiplier, color } of bands) {
      ctx.beginPath();
      ctx.arc(0, 0, outer, start, end);
      ctx.arc(0, 0, inner, end, start, true);
      ctx.closePath();
      fill(color, sameDart(selection, { segment, multiplier }));
    }

    const labelRadius = 185;
    ctx.fillStyle = "#f1f5f9";
    ctx.font = "600 15px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(segment), Math.cos(middle) * labelRadius, Math.sin(middle) * labelRadius);
  });

  ctx.beginPath();
  ctx.arc(0, 0, rings.singleBull, 0, 2 * Math.PI);
  ctx.moveTo(rings.doubleBull, 0);
  ctx.arc(0, 0, rings.doubleBull, 0, 2 * Math.PI, true);
  fill("#13765c", sameDart(selection, { segment: 25, multiplier: 1 }));
  ctx.beginPath();
  ctx.arc(0, 0, rings.doubleBull, 0, 2 * Math.PI);
  fill("#aa3442", sameDart(selection, { segment: 25, multiplier: 2 }));
}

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
