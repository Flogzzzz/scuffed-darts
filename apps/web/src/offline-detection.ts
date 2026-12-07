import type { DartPosition } from "./dartboard";

export function detectDartEndpoints(before: ImageData, after: ImageData): DartPosition[] {
  const { width, height } = before;
  if (after.width !== width || after.height !== height) return [];
  const mask = new Uint8Array(width * height);
  let changed = 0;
  for (let i = 0; i < mask.length; i++) {
    const offset = i * 4;
    const delta = Math.abs(before.data[offset] - after.data[offset]) +
      Math.abs(before.data[offset + 1] - after.data[offset + 1]) +
      Math.abs(before.data[offset + 2] - after.data[offset + 2]);
    if (delta >= 95) { mask[i] = 1; changed++; }
  }
  if (changed > mask.length * 0.09) return [];

  let best: number[] = [];
  let direction = 0;
  let bestStrength = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const component = [i];
    mask[i] = 0;
    for (let cursor = 0; cursor < component.length; cursor++) {
      const pixel = component[cursor];
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const neighbour = ny * width + nx;
          if (mask[neighbour]) { mask[neighbour] = 0; component.push(neighbour); }
        }
      }
    }
    const count = component.length;
    if (count < 12 || count > mask.length * 0.035) continue;
    let sumX = 0, sumY = 0, sumXX = 0, sumXY = 0, sumYY = 0;
    for (const pixel of component) {
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      sumX += x; sumY += y; sumXX += x * x; sumXY += x * y; sumYY += y * y;
    }
    const xx = sumXX / count - (sumX / count) ** 2;
    const yy = sumYY / count - (sumY / count) ** 2;
    const xy = sumXY / count - sumX * sumY / count ** 2;
    const spread = Math.hypot(xx - yy, 2 * xy);
    const major = (xx + yy + spread) / 2;
    const minor = Math.max(1, (xx + yy - spread) / 2);
    if (major < 12 || major / minor < 2) continue;
    const strength = major / Math.sqrt(minor) * Math.min(12, Math.sqrt(count));
    if (strength > bestStrength) {
      bestStrength = strength;
      best = component;
      direction = Math.atan2(2 * xy, xx - yy) / 2;
    }
  }
  if (!best.length) return [];
  const cos = Math.cos(direction);
  const sin = Math.sin(direction);
  const projected = best.map((pixel) => {
    const x = pixel % width;
    const y = Math.floor(pixel / width);
    return { x, y, along: x * cos + y * sin };
  }).sort((a, b) => a.along - b.along);
  const edge = Math.max(1, Math.floor(projected.length * 0.025));
  const edgeWidth = Math.max(3, (projected.at(-1)!.along - projected[0].along) * 0.14);
  const widthAt = (start: number) => {
    const values = projected.filter((point) => Math.abs(point.along - start) <= edgeWidth)
      .map(({ x, y }) => -x * sin + y * cos);
    return Math.max(...values) - Math.min(...values);
  };
  const ends = [projected.slice(0, edge), projected.slice(-edge)];
  if (widthAt(projected[0].along) > widthAt(projected.at(-1)!.along)) ends.reverse();
  return ends.map((pixels) => ({
    x: pixels.reduce((sum, point) => sum + point.x + 0.5, 0) / (pixels.length * width),
    y: pixels.reduce((sum, point) => sum + point.y + 0.5, 0) / (pixels.length * height),
  }));
}
