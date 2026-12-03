export interface DartHit {
  segment: number;
  multiplier: number;
}

export const segmentOrder = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
export const sectorAngle = (2 * Math.PI) / segmentOrder.length;
export const boardRadius = 202;
export const rings = {
  doubleBull: 6.35,
  singleBull: 15.9,
  tripleInner: 99,
  tripleOuter: 107,
  doubleInner: 162,
  doubleOuter: 170,
};

export function dartAtPoint(x: number, y: number): DartHit | null {
  const radius = Math.hypot(x, y);
  if (radius > rings.doubleOuter) return null;
  if (radius <= rings.doubleBull) return { segment: 25, multiplier: 2 };
  if (radius <= rings.singleBull) return { segment: 25, multiplier: 1 };

  const angle = Math.atan2(x, -y);
  const index = Math.round(angle / sectorAngle);
  const segment = segmentOrder[(index + segmentOrder.length) % segmentOrder.length];
  if (radius >= rings.doubleInner) return { segment, multiplier: 2 };
  if (radius >= rings.tripleInner && radius <= rings.tripleOuter) return { segment, multiplier: 3 };
  return { segment, multiplier: 1 };
}

export function dartName(dart: DartHit) {
  if (dart.multiplier === 0) return "MISS";
  if (dart.segment === 25) return dart.multiplier === 2 ? "DB" : "SB";
  const prefix = dart.multiplier === 3 ? "T" : dart.multiplier === 2 ? "D" : "S";
  return `${prefix}${dart.segment}`;
}

export function sameDart(a: DartHit | null, b: DartHit) {
  return a?.segment === b.segment && a.multiplier === b.multiplier;
}
