import { dartName, type DartHit } from "./dartboard";
import { VisitDartboard } from "./VisitDartboard";

interface Props {
  darts: DartHit[];
  checkout: DartHit[];
  completed: boolean;
  disabled: boolean;
  onEdit?: (index: number, dart: DartHit | null) => void;
}

export function DartFields({ darts, checkout, completed, disabled, onEdit }: Props) {
  return (
    <div className="visit-throws">
      <VisitDartboard darts={darts} disabled={disabled} onEdit={onEdit} />
      <div className="darts">
        {[0, 1, 2].map((index) => {
          const dart = darts[index];
          const hint = !completed && checkout[index - darts.length];
          const editable = onEdit && (dart || (!completed && index === darts.length));
          const content = (
            <>
              <small>DART {index + 1}</small>
              <strong className={hint && !dart ? "checkout-hint" : undefined}>
                {dart ? dartName(dart) : hint ? dartName(hint) : editable ? "+" : "–"}
              </strong>
            </>
          );
          return editable ? (
            <button
              className="dart dart-edit"
              type="button"
              key={index}
              disabled={disabled}
              onClick={() => onEdit(index, dart ?? null)}
              aria-label={dart ? `Dart ${index + 1} korrigieren, ${dartName(dart)}` : `Dart ${index + 1} nachtragen`}
              title={dart ? "Treffer korrigieren" : "Treffer nachtragen"}
            >
              {content}
            </button>
          ) : <div className="dart" key={index}>{content}</div>;
        })}
      </div>
    </div>
  );
}
