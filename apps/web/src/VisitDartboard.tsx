import { useEffect, useRef } from "react";
import { boardRadius, dartName, drawBoard, rings, sameDart, sectorAngle, segmentOrder, type DartHit } from "./dartboard";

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
}

export function VisitDartboard({ darts, disabled, onEdit }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) drawBoard(canvas.current, null);
  }, []);

  const markers: { dart: DartHit; indices: number[] }[] = [];
  darts.forEach((dart, index) => {
    const marker = markers.find((item) => sameDart(item.dart, dart) &&
      item.dart.position?.x === dart.position?.x && item.dart.position?.y === dart.position?.y);
    if (marker) marker.indices.push(index);
    else markers.push({ dart, indices: [index] });
  });
  const bothBulls = markers.filter(({ dart }) => dart.segment === 25 && !dart.position).length === 2;

  return (
    <div className="visit-dartboard" role="group" aria-label="Treffer auf der Dartscheibe">
      <canvas ref={canvas} width={808} height={808} aria-hidden="true" />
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
