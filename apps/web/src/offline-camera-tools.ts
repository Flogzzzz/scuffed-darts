import type { DartPosition } from "./dartboard";
import { calibrateCamera } from "./offline-calibration";

export function differenceImage(before: ImageData, after: ImageData) {
  const canvas = document.createElement("canvas");
  canvas.width = before.width;
  canvas.height = before.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(before.width, before.height);
  for (let pixel = 0; pixel < image.data.length; pixel += 4) {
    const delta = (Math.abs(before.data[pixel] - after.data[pixel]) +
      Math.abs(before.data[pixel + 1] - after.data[pixel + 1]) +
      Math.abs(before.data[pixel + 2] - after.data[pixel + 2])) / 3;
    image.data.fill(delta, pixel, pixel + 3);
    image.data[pixel + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

export const landmarks = ["D20", "D6", "D3", "D11", "T20", "T6", "T3", "T11"];

export function calibrationKey(id: string) {
  return `scuffed-darts.offline.calibration.${id}`;
}

export function readCalibration(id: string): DartPosition[] {
  if (!id) return [];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(calibrationKey(id)) ?? "null");
    if (!Array.isArray(saved) || (saved.length !== 4 && saved.length !== landmarks.length)) return [];
    const valid = saved.every((point: DartPosition | null) => point && Number.isFinite(point.x) &&
      Number.isFinite(point.y) && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1);
    return valid && calibrateCamera(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function captureCameraFrame(image: HTMLVideoElement | null) {
  if (!image?.videoWidth || !image.videoHeight) return null;
  const frame = document.createElement("canvas");
  frame.width = 480;
  frame.height = Math.max(1, Math.round(480 * image.videoHeight / image.videoWidth));
  const context = frame.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, frame.width, frame.height);
  return context.getImageData(0, 0, frame.width, frame.height);
}
