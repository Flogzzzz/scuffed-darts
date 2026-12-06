import type {
  Dart,
  OutMode,
  Multiplier,
} from "./types";
import { doubleOutTable } from "./double-out-table";

export function dartScore(dart: Dart): number {
  return dart.segment * dart.multiplier;
}

export function isValidDart(dart: Dart): boolean {
  if (dart.segment === 0) {
    return dart.multiplier === 0;
  }

  if (dart.segment === 25) {
    return dart.multiplier === 1 || dart.multiplier === 2;
  }

  return (
    Number.isInteger(dart.segment) &&
    dart.segment >= 1 &&
    dart.segment <= 20 &&
    [1, 2, 3].includes(dart.multiplier)
  );
}

export function isValidOut(
  dart: Dart,
  mode: OutMode
): boolean {
  if (dartScore(dart) <= 0) return false;

  switch (mode) {
    case "single":
      return true;

    case "double":
      return dart.multiplier === 2;

    case "master":
      return (
        dart.multiplier === 2 ||
        dart.multiplier === 3
      );
  }
}

export function dartName(dart: Dart): string {
  if (dart.multiplier === 0) return "MISS";

  if (dart.segment === 25) {
    return dart.multiplier === 2 ? "DB" : "SB";
  }

  const prefix = {
    1: "S",
    2: "D",
    3: "T",
  }[dart.multiplier];

  return `${prefix}${dart.segment}`;
}

const targets: Dart[] = [];

for (let segment = 1; segment <= 20; segment++) {
  for (const multiplier of [1, 2, 3] as Multiplier[]) {
    targets.push({ segment, multiplier });
  }
}

targets.push(
  { segment: 25, multiplier: 1 },
  { segment: 25, multiplier: 2 }
);

targets.sort((a, b) => dartScore(b) - dartScore(a));

export function canCheckoutWithOneDart(
  remaining: number,
  mode: OutMode
): boolean {
  return targets.some(
    dart =>
      dartScore(dart) === remaining &&
      isValidOut(dart, mode)
  );
}

export function getCheckouts(
  remaining: number,
  dartsLeft: number,
  mode: OutMode,
  limit = 5
): Dart[][] {
  if (
    !Number.isInteger(remaining) ||
    remaining <= 0 ||
    remaining > 180 ||
    !Number.isInteger(dartsLeft) ||
    dartsLeft < 1 ||
    dartsLeft > 3
  ) {
    return [];
  }

  const results: Dart[][] = [];

  function search(
    score: number,
    left: number,
    path: Dart[]
  ) {
    if (left === 0) return;

    for (const dart of targets) {
      const next = score - dartScore(dart);

      if (next < 0) continue;

      if (next === 0) {
        if (isValidOut(dart, mode)) {
          results.push([...path, dart]);
        }

        continue;
      }

      if (mode !== "single" && next === 1) {
        continue;
      }

      if (left > 1) {
        search(next, left - 1, [...path, dart]);
      }
    }
  }

  search(remaining, dartsLeft, []);

  const preferredDoubles = [
    20, 16, 18, 12, 10, 8, 4, 2, 1,
  ];

  function preference(path: Dart[]): number {
    const last = path[path.length - 1];

    if (last.multiplier !== 2) return 50;

    const index = preferredDoubles.indexOf(last.segment);

    return index === -1 ? 30 : index;
  }

  results.sort(
    (a, b) =>
      a.length - b.length ||
      preference(a) - preference(b)
  );

  const preferredRoute = mode === "double" ? doubleOutTable[remaining] : undefined;
  if (preferredRoute) {
    const index = results.findIndex((path) => path.map(dartName).join(" ") === preferredRoute);
    if (index > 0) results.unshift(...results.splice(index, 1));
  }

  return results.slice(0, Math.max(0, limit));
}
