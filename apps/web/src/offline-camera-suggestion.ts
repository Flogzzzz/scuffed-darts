import type { DartPosition } from "./dartboard";

export interface CameraCandidate {
  point: DartPosition;
  position: DartPosition | null;
  field: string | null;
}

interface Marker {
  camera: number;
  marker: number;
}

// The projected coordinates use the double ring radius as one unit.
const maxDistance = 0.06;

export function suggestCameraHit(views: CameraCandidate[][]) {
  const matches = new Map<string, { field: string; distance: number; support: Marker[] }>();
  const candidates = views.flatMap((view, camera) => view.map((candidate, marker) => ({
    ...candidate, camera, marker,
  })));

  for (const left of candidates) {
    if (!left.position || !left.field || left.field === "MISS") continue;
    for (const right of candidates) {
      if (right.camera <= left.camera || !right.position || right.field !== left.field) continue;
      const distance = Math.hypot(left.position.x - right.position.x, left.position.y - right.position.y);
      if (distance > maxDistance) continue;
      const previous = matches.get(left.field);
      if (!previous || distance < previous.distance) {
        matches.set(left.field, {
          field: left.field,
          distance,
          support: [{ camera: left.camera, marker: left.marker }, { camera: right.camera, marker: right.marker }],
        });
      }
    }
  }

  if (matches.size === 1) return { status: "agreement" as const, ...[...matches.values()][0] };
  if (!candidates.length) return { status: "no-marker" as const };
  return { status: "review" as const };
}
