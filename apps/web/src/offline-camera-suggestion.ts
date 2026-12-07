import type { DartPosition } from "./dartboard";

export interface CameraCandidate {
  point: DartPosition;
  position: DartPosition | null;
  field: string | null;
}

// The projected coordinates use the double ring radius as one unit.
const maxDistance = 0.06;

export function suggestCameraHit(first: CameraCandidate[], second: CameraCandidate[]) {
  const matches = new Map<string, { field: string; distance: number; markers: [number, number] }>();
  for (const [leftIndex, left] of first.entries()) {
    if (!left.position || !left.field || left.field === "MISS") continue;
    for (const [rightIndex, right] of second.entries()) {
      if (!right.position || right.field !== left.field) continue;
      const distance = Math.hypot(left.position.x - right.position.x, left.position.y - right.position.y);
      if (distance > maxDistance) continue;
      const previous = matches.get(left.field);
      if (!previous || distance < previous.distance) {
        matches.set(left.field, { field: left.field, distance, markers: [leftIndex, rightIndex] });
      }
    }
  }

  if (matches.size === 1) return { status: "agreement" as const, ...[...matches.values()][0] };
  if (!first.length && !second.length) return { status: "no-marker" as const };
  return { status: "review" as const };
}
