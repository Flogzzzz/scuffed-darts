import { Fragment } from "react";
import { careerRoundName, type Pairing } from "./career-season";

export function CareerBracket({ rounds, name }: { rounds: Pairing[][]; name: (id: string) => string | undefined }) {
  const openingMatches = rounds[0]?.length ?? 0;
  if (!openingMatches) return null;

  return (
    <div className="career-table-scroll">
      <div className="career-bracket" aria-label="Turnierbaum">
        {Array.from({ length: Math.log2(openingMatches) + 1 }, (_, index) => {
          const size = openingMatches / 2 ** index;
          return (
            <Fragment key={index}>
              {index > 0 && (
                <svg className="career-bracket-lines" viewBox="0 0 32 100" preserveAspectRatio="none" aria-hidden="true">
                  {Array.from({ length: size }, (_, match) => {
                    const top = (match + 0.25) * 100 / size;
                    const bottom = (match + 0.75) * 100 / size;
                    return <path key={match} d={`M0 ${top} H16 V${bottom} H0 M16 ${(top + bottom) / 2} H32`} />;
                  })}
                </svg>
              )}
              <section className="career-bracket-round">
                <h4>{careerRoundName[size]}</h4>
                <div className="career-bracket-matches">
                  {Array.from({ length: size }, (_, matchIndex) => {
                    const match = rounds[index]?.[matchIndex];
                    return (
                      <div className="career-bracket-slot" key={matchIndex}>
                        <div className="career-bracket-match">
                          {[match?.first, match?.second].map((id, position) => {
                            const outcome = !match?.winner ? undefined : match.winner === id ? "Sieg" : "Aus";
                            return <div key={position} className={outcome === "Sieg" ? "career-player" : undefined}>
                              <span>{id ? name(id) : "Offen"}</span>
                              {outcome && <span className="career-bracket-outcome">{outcome}</span>}
                            </div>;
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
