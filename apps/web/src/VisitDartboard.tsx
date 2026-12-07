import { useContext, useEffect, useRef, useState } from "react";
import { DartCorrectionContext } from "./dart-correction-context";
import { boardRadius, boardPointAtPointer, dartAtPoint, dartName, drawBoard, rings, sameDart, sectorAngle, segmentOrder, type DartHit, type DartPosition } from "./dartboard";

function markerPosition(dart: DartHit) {
  if (dart.position) return { x: dart.position.x * rings.doubleOuter, y: dart.position.y * rings.doubleOuter };
  if (dart.multiplier === 0) return { x: 0, y: 191 };
  if (dart.segment === 25) {
    return dart.multiplier === 2 ? { x: 0, y: 0 } : { x: 10, y: -6 };
  }
  const angle = sectorAngle * segmentOrder.indexOf(dart.segment);
  const radius = dart.multiplier === 2 ? (rings.doubleInner + rings.doubleOuter) / 2
    : dart.multiplier === 3 ? (rings.tripleInner + rings.tripleOuter) / 2 : 69;
  return { x: Math.sin(angle) * radius, y: -Math.cos(angle) * radius };
}

interface Props {
  darts: DartHit[];
  disabled: boolean;
  onEdit?: (index: number, dart: DartHit) => void;
  onSelectPosition?: (position: DartPosition) => void;
  camera?: boolean;
}

export function VisitDartboard({ darts, disabled, onEdit, onSelectPosition, camera = true }: Props) {
  const renderCorrection = useContext(DartCorrectionContext);
  return renderCorrection
    ? renderCorrection((selection, onSelect) => <BoardDisplay darts={darts} disabled={disabled} selection={selection} onSelect={onSelect} camera={camera} />)
    : <BoardDisplay darts={darts} disabled={disabled} onEdit={onEdit} onSelectPosition={onSelectPosition} camera={camera} />;
}

function BoardCamera() {
  const [failed, setFailed] = useState(false);
  const [offset, setOffset] = useState(50);
  if (failed) return null;
  return (
    <div className="visit-board-camera" aria-hidden="true">
      <img src="/api/autodarts/board-camera" alt="" style={{ transform: `translate(-${offset}%, -50%)` }}
        onLoad={({ currentTarget: image }) => {
          // The calibrated feed arranges square images side by side.
          const cameras = Math.max(1, Math.round(image.naturalWidth / image.naturalHeight));
          if (Number.isFinite(cameras)) setOffset((Math.floor((cameras - 1) / 2) + 0.5) / cameras * 100);
        }} onError={() => setFailed(true)} />
    </div>
  );
}

function BoardDisplay({ darts, disabled, onEdit, onSelectPosition, selection = null, onSelect, camera }: Props & {
  selection?: DartHit | null;
  onSelect?: (dart: DartHit) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const selecting = Boolean(onSelect || onSelectPosition);
  useEffect(() => {
    if (canvas.current) drawBoard(canvas.current, selection);
  }, [selection]);
  useEffect(() => {
    if (selecting && window.matchMedia("(max-width: 700px)").matches) {
      canvas.current?.scrollIntoView({ block: "nearest" });
    }
  }, [selecting]);

  const markers: { dart: DartHit; indices: number[] }[] = [];
  darts.forEach((dart, index) => {
    const marker = markers.find((item) => sameDart(item.dart, dart) &&
      item.dart.position?.x === dart.position?.x && item.dart.position?.y === dart.position?.y);
    if (marker) marker.indices.push(index);
    else markers.push({ dart, indices: [index] });
  });
  const bothBulls = markers.filter(({ dart }) => dart.segment === 25 && !dart.position).length === 2;

  return (
    <div className={selecting ? "visit-dartboard selecting" : "visit-dartboard"} role="group" aria-label="Treffer auf der Dartscheibe">
      <canvas ref={canvas} width={808} height={808} role={selecting ? "img" : undefined}
        aria-hidden={!selecting} aria-label={selecting ? "Dartscheibe zur Trefferauswahl" : undefined}
        onClick={selecting ? ((event) => {
          if (disabled) return;
          const { x, y } = boardPointAtPointer(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
          if (onSelectPosition && Math.hypot(x, y) <= rings.doubleOuter * 1.17) {
            onSelectPosition({ x: x / rings.doubleOuter, y: y / rings.doubleOuter });
          } else {
            const hit = dartAtPoint(x, y);
            if (hit) onSelect?.({ ...hit, position: { x: x / rings.doubleOuter, y: y / rings.doubleOuter } });
          }
        }) : undefined} />
      {camera && <BoardCamera />}
      {selection?.position && (
        <span className="visit-board-selection" aria-hidden="true"
          style={{ left: `${50 + selection.position.x * rings.doubleOuter / (2 * boardRadius) * 100}%`,
            top: `${50 + selection.position.y * rings.doubleOuter / (2 * boardRadius) * 100}%` }} />
      )}
      {markers.map(({ dart, indices }) => {
        const { x, y } = markerPosition(dart);
        return (
          <div className="visit-dart-markers" key={indices[0]} style={{
            left: `${50 + x / (2 * boardRadius) * 100}%`,
            top: `${50 + y / (2 * boardRadius) * 100}%`,
            transform: bothBulls && dart.segment === 25 && !dart.position
              ? dart.multiplier === 2 ? "translate(calc(-100% - 3px), -50%)" : "translate(3px, -50%)"
              : undefined,
          }}>
            {indices.map((index) => {
              const label = `Dart ${index + 1} · ${dartName(dart)}`;
              return onEdit ? (
                <button type="button" key={index} disabled={disabled} aria-label={`${label} korrigieren`}
                  title={label} onClick={() => onEdit(index, dart)}>{index + 1}</button>
              ) : <span key={index} aria-label={label} title={label}>{index + 1}</span>;
            })}
          </div>
        );
      })}
    </div>
  );
}
