import { rings, type DartPosition } from "./dartboard";

const outerPoints = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];

const tripleRadius = (rings.tripleInner + rings.tripleOuter) / (2 * rings.doubleOuter);
const boardPoints = [...outerPoints, ...outerPoints.map(({ x, y }) => ({ x: x * tripleRadius, y: y * tripleRadius }))];

export function calibrateCamera(points: readonly DartPosition[]) {
  if (points.length !== 4 && points.length !== boardPoints.length) return null;
  const equations = points.flatMap(({ x, y }, index) => {
    const { x: u, y: v } = boardPoints[index];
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
