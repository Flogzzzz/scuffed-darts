import { rings, sectorAngle, segmentOrder, type DartPosition } from "./dartboard";

const outerPoints = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];

const tripleRadius = (rings.tripleInner + rings.tripleOuter) / (2 * rings.doubleOuter);
const extraSegments = [18, 2, 7, 12];
const radialLandmark = (segment: number, radius: number) => {
  const angle = segmentOrder.indexOf(segment) * sectorAngle;
  return { x: Math.sin(angle) * radius, y: -Math.cos(angle) * radius };
};

const legacyLandmarks = [
  ...[20, 6, 3, 11].map((segment, index) => ({ field: `D${segment}`, position: outerPoints[index], target: "double" })),
  ...[20, 6, 3, 11].map((segment, index) => ({
    field: `T${segment}`, position: { x: outerPoints[index].x * tripleRadius, y: outerPoints[index].y * tripleRadius }, target: "triple",
  })),
  { field: "Bull", position: { x: 0, y: 0 }, target: "bull" },
  ...extraSegments.map((segment) => ({ field: `D${segment}`, position: radialLandmark(segment, 1), target: "double" })),
  ...extraSegments.map((segment) => ({ field: `T${segment}`, position: radialLandmark(segment, tripleRadius), target: "triple" })),
];

const wireBoundaries = [0, 2, 5, 7, 10, 12, 15, 17];

export const wireLandmarks = [
  { ring: "?usseren Draht des Doppelrings", radius: rings.doubleOuter },
  { ring: "inneren Draht des Triple-Rings", radius: rings.tripleInner },
].flatMap(({ ring, radius }) => wireBoundaries.map((index) => {
  const angle = (index + 0.5) * sectorAngle;
  const scale = radius / rings.doubleOuter;
  return {
    ring,
    fields: [segmentOrder[index], segmentOrder[(index + 1) % segmentOrder.length]],
    position: { x: Math.sin(angle) * scale, y: -Math.cos(angle) * scale },
  };
}));

export function isCalibrationLength(length: number) {
  return length === 4 || length === 8 || length === legacyLandmarks.length || length === wireLandmarks.length;
}

export function calibrateCamera(points: readonly DartPosition[]) {
  if (!isCalibrationLength(points.length)) return null;
  const landmarks = points.length === wireLandmarks.length ? wireLandmarks : legacyLandmarks;
  const equations = points.flatMap(({ x, y }, index) => {
    const { x: u, y: v } = landmarks[index].position;
    return [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]];
  });

  // Fit the homography to all available landmarks by least squares.
  const rows = Array.from({ length: 8 }, (_, unknown) =>
    Array.from({ length: 9 }, (_, column) => equations.reduce((sum, row) => sum + row[unknown] * row[column], 0)));

  for (let column = 0; column < 8; column++) {
    let pivot = column;
    for (let row = column + 1; row < 8; row++) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
    }
    if (Math.abs(rows[pivot][column]) < 1e-8) return null;
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    const scale = rows[column][column];
    rows[column] = rows[column].map((value) => value / scale);
    for (let row = 0; row < 8; row++) {
      if (row === column) continue;
      const factor = rows[row][column];
      rows[row] = rows[row].map((value, index) => value - factor * rows[column][index]);
    }
  }

  const [a, b, c, d, e, f, g, h] = rows.map((row) => row[8]);
  return ({ x, y }: DartPosition): DartPosition | null => {
    const scale = g * x + h * y + 1;
    if (Math.abs(scale) < 1e-8) return null;
    return { x: (a * x + b * y + c) / scale, y: (d * x + e * y + f) / scale };
  };
}
