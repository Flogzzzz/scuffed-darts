export interface DartPosition {
  x: number;
  y: number;
}

export interface DartHit {
  segment: number;
  multiplier: number;
  position?: DartPosition;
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

export function boardPointAtPointer(bounds: DOMRect, clientX: number, clientY: number) {
  return {
    x: ((clientX - bounds.left) / bounds.width * 2 - 1) * boardRadius,
    y: ((clientY - bounds.top) / bounds.height * 2 - 1) * boardRadius,
  };
}

export function dartAtBoardPointer(bounds: DOMRect, clientX: number, clientY: number) {
  const { x, y } = boardPointAtPointer(bounds, clientX, clientY);
  const hit = dartAtPoint(x, y);
  return hit && { ...hit, position: { x: x / rings.doubleOuter, y: y / rings.doubleOuter } };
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

export function drawBoard(canvas: HTMLCanvasElement, selection: DartHit | null) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const ctx = context;

  const center = canvas.width / 2;
  const scale = center / boardRadius;
  ctx.setTransform(scale, 0, 0, scale, center, center);
  ctx.clearRect(-boardRadius, -boardRadius, 2 * boardRadius, 2 * boardRadius);

  function fill(color: string, selected = false) {
    ctx.fillStyle = selected ? "#e9b44c" : color;
    ctx.fill();
    ctx.strokeStyle = "#171c23";
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(0, 0, boardRadius - 3, 0, 2 * Math.PI);
  fill("#161c25");

  segmentOrder.forEach((segment, index) => {
    const middle = index * sectorAngle - Math.PI / 2;
    const start = middle - sectorAngle / 2;
    const end = middle + sectorAngle / 2;
    const single = index % 2 ? "#e9d6aa" : "#242830";
    const ring = index % 2 ? "#13765c" : "#aa3442";
    const bands = [
      { inner: rings.singleBull, outer: rings.tripleInner, multiplier: 1, color: single },
      { inner: rings.tripleInner, outer: rings.tripleOuter, multiplier: 3, color: ring },
      { inner: rings.tripleOuter, outer: rings.doubleInner, multiplier: 1, color: single },
      { inner: rings.doubleInner, outer: rings.doubleOuter, multiplier: 2, color: ring },
    ];
    for (const { inner, outer, multiplier, color } of bands) {
      ctx.beginPath();
      ctx.arc(0, 0, outer, start, end);
      ctx.arc(0, 0, inner, end, start, true);
      ctx.closePath();
      fill(color, sameDart(selection, { segment, multiplier }));
    }

    const labelRadius = 185;
    ctx.fillStyle = "#f1f5f9";
    ctx.font = "600 15px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(segment), Math.cos(middle) * labelRadius, Math.sin(middle) * labelRadius);
  });

  ctx.beginPath();
  ctx.arc(0, 0, rings.singleBull, 0, 2 * Math.PI);
  ctx.moveTo(rings.doubleBull, 0);
  ctx.arc(0, 0, rings.doubleBull, 0, 2 * Math.PI, true);
  fill("#13765c", sameDart(selection, { segment: 25, multiplier: 1 }));
  ctx.beginPath();
  ctx.arc(0, 0, rings.doubleBull, 0, 2 * Math.PI);
  fill("#aa3442", sameDart(selection, { segment: 25, multiplier: 2 }));
}
