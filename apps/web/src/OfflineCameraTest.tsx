import { useEffect, useRef, useState } from "react";
import { dartAtPoint, dartName, rings, type DartHit, type DartPosition } from "./dartboard";
import { detectDartEndpoints } from "./offline-detection";
import { calibrateCamera } from "./offline-calibration";
import { VisitDartboard } from "./VisitDartboard";

interface DetectionExample {
  difference: string;
  width: number;
  height: number;
  expected: DartPosition;
  field: string;
  candidates: DartPosition[];
}

function differenceImage(before: ImageData, after: ImageData) {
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

const landmarks = ["D20", "D6", "D3", "D11", "T20", "T6", "T3", "T11"];

function calibrationKey(id: string) {
  return `scuffed-darts.offline.calibration.${id}`;
}

function readCalibration(id: string): DartPosition[] {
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

export function OfflineCameraTest() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [collecting, setCollecting] = useState(true);
  const [points, setPoints] = useState<DartPosition[]>([]);
  const [notice, setNotice] = useState("");
  const [hit, setHit] = useState<DartHit | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const request = useRef(0);
  const project = collecting ? null : calibrateCamera(points);
  const baseline = useRef<ImageData | null>(null);
  const [hasBaseline, setHasBaseline] = useState(false);
  const [candidates, setCandidates] = useState<DartPosition[]>([]);
  const [detectionStatus, setDetectionStatus] = useState("");
  const detectedFrames = useRef<{ before: ImageData; after: ImageData } | null>(null);
  const [manualTip, setManualTip] = useState<DartPosition | null>(null);
  const [examples, setExamples] = useState<DetectionExample[]>([]);

  function addExample() {
    const frames = detectedFrames.current;
    if (!frames || !manualTip || !hit || examples.length >= 20) return;
    const difference = differenceImage(frames.before, frames.after);
    if (!difference) return;
    setExamples((previous) => [...previous, {
      difference, width: frames.before.width, height: frames.before.height,
      expected: manualTip, field: dartName(hit), candidates,
    }]);
    setManualTip(null);
  }

  function downloadExamples() {
    const file = new Blob([JSON.stringify({ version: 1, examples })], { type: "application/json" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "scuffed-darts-offline-diagnose.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function resetDetection() {
    baseline.current = null;
    detectedFrames.current = null;
    setManualTip(null);
    setHasBaseline(false);
    setCandidates([]);
    setDetectionStatus("");
  }

  function capture() {
    const image = video.current;
    if (!image?.videoWidth || !image.videoHeight) return null;
    const frame = document.createElement("canvas");
    frame.width = 480;
    frame.height = Math.max(1, Math.round(480 * image.videoHeight / image.videoWidth));
    const context = frame.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, frame.width, frame.height);
    return context.getImageData(0, 0, frame.width, frame.height);
  }

  function prepareDetection() {
    const frame = capture();
    if (!frame) {
      setDetectionStatus("Das Kamerabild ist noch nicht bereit.");
      return;
    }
    baseline.current = frame;
    detectedFrames.current = null;
    setManualTip(null);
    setHasBaseline(true);
    setCandidates([]);
    setHit(null);
    setDetectionStatus("Wirf jetzt genau einen Dart und warte, bis er ruhig steckt.");
  }

  function detect() {
    const frame = capture();
    if (!frame || !baseline.current) return;
    if (frame.width !== baseline.current.width || frame.height !== baseline.current.height) {
      resetDetection();
      setDetectionStatus("Die Bildgrösse hat sich geändert. Speichere ein neues Vergleichsbild.");
      return;
    }
    detectedFrames.current = { before: baseline.current, after: frame };
    setManualTip(null);
    const points = detectDartEndpoints(baseline.current, frame);
    setCandidates(points);
    setDetectionStatus(points.length ? "Prüfe beide Endpunkte und wähle die Dartspitze." :
      "Kein eindeutiger Dart gefunden. Klicke auf die Spitze oder nimm ein neues Vergleichsbild auf.");
  }

  function stop() {
    request.current += 1;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setActive(false);
    resetDetection();
  }

  useEffect(() => () => {
    request.current += 1;
    stream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function start(selectedId = deviceId) {
    stop();
    setBusy(true);
    setError("");
    setNotice("");
    const id = request.current;
    try {
      if (!navigator.mediaDevices) throw new Error("Kamera benötigt localhost und Browserzugriff.");
      const next = await navigator.mediaDevices.getUserMedia({
        video: selectedId ? { deviceId: { exact: selectedId } } : true,
        audio: false,
      });
      if (id !== request.current || !video.current) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = next;
      video.current.srcObject = next;
      const available = await navigator.mediaDevices.enumerateDevices();
      if (id !== request.current) return;
      setDevices(available.filter((device) => device.kind === "videoinput"));
      const actualId = next.getVideoTracks()[0]?.getSettings().deviceId ?? selectedId;
      const previous = readCalibration(actualId);
      setDeviceId(actualId);
      setPoints(previous);
      setCollecting(previous.length === 0);
      if (previous.length) setNotice("Gespeicherte Kalibrierung geladen.");
      setHit(null);
      setActive(true);
    } catch (failure) {
      if (id !== request.current) return;
      stop();
      setError(failure instanceof Error ? failure.message : "Die Kamera liess sich nicht öffnen.");
    } finally {
      setBusy(false);
    }
  }

  function selectPoint(point: DartPosition, manual = false) {
    if (collecting && points.length < landmarks.length) {
      const next = [...points, point];
      setPoints(next);
      if (next.length === landmarks.length) setCollecting(false);
      if (deviceId && next.length === landmarks.length && calibrateCamera(next)) {
        try {
          localStorage.setItem(calibrationKey(deviceId), JSON.stringify(next));
          setNotice("Kalibrierung für diese Kamera gespeichert.");
        } catch {
          setNotice("Kalibrierung ist nur für diese Sitzung verfügbar.");
        }
      }
      return;
    }
    const position = project?.(point);
    if (!position) return;
    setManualTip(manual && detectedFrames.current ? point : null);
    const dart = dartAtPoint(position.x * rings.doubleOuter, position.y * rings.doubleOuter);
    setHit(dart ? { ...dart, position } : { segment: 0, multiplier: 0 });
  }

  return (
    <section className="panel">
      <h2>Offline-Kameratest</h2>
      <p>Schliesse Autodarts, damit der Browser die USB-Kameras öffnen kann. Bild und Auswertung bleiben auf diesem Rechner.</p>
      <div className="setup-grid">
        <label>
          Kamera
          <select value={deviceId} disabled={busy} onChange={(event) => {
            const nextId = event.currentTarget.value;
            setDeviceId(nextId);
            void start(nextId);
          }}>
            <option value="">Standardkamera</option>
            {devices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Kamera ${index + 1}`}</option>)}
          </select>
        </label>
        <div className="recent-visit-darts">
          <button type="button" disabled={busy} onClick={() => void start()}>Kamera öffnen</button>
          <button type="button" disabled={!active || busy} onClick={stop}>Kamera schliessen</button>
        </div>
      </div>
      {error && <p role="alert" className="offline">{error}</p>}
      <div hidden={!active}>
        {notice && <p role="status" className="online">{notice}</p>}
        <p role="status">{collecting && points.length < landmarks.length
          ? `Klicke auf die Mitte des Felds ${landmarks[points.length]} ${points.length < 4 ? "genau am äusseren Doppelring" : "genau in der Mitte des Triple-Rings"}.`
          : project ? "Klicke im Kamerabild auf eine Dartspitze oder ein Segment, um die lokale Wertung zu prüfen."
            : "Die Kalibrierpunkte liegen ungünstig. Kalibriere erneut."}</p>
        {!collecting && points.length === 4 && <p>Diese Kamera nutzt vier Punkte. Mit Neu kalibrieren kannst du vier Triple-Punkte ergänzen.</p>}
        <div className="setup-grid">
          <div className="offline-camera-frame">
          <video autoPlay muted playsInline ref={video} className="offline-camera-preview"
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              selectPoint({ x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height }, true);
            }} />
            {candidates.map((candidate, index) => (
              <button key={index} type="button" className="offline-tip-candidate"
                aria-label={`Kandidat ${index + 1} als Dartspitze wählen`}
                style={{ left: `${candidate.x * 100}%`, top: `${candidate.y * 100}%` }}
                onClick={() => selectPoint(candidate)}>{index + 1}</button>
            ))}
          </div>
          <div>
            <VisitDartboard darts={hit ? [hit] : []} camera={false} disabled />
            {hit && <p role="status"><strong>{dartName(hit)}</strong> · {hit.segment * hit.multiplier} Punkte</p>}
          </div>
        </div>
        <div className="recent-visit-darts">
          <button type="button" onClick={() => { setPoints([]); setCollecting(true); setHit(null); setNotice(""); resetDetection(); }}>Neu kalibrieren</button>
          <button type="button" disabled={!project} onClick={prepareDetection}>Vergleichsbild speichern</button>
          <button type="button" disabled={!hasBaseline} onClick={detect}>Dart suchen</button>
        </div>
        {detectionStatus && <p role="status">{detectionStatus}</p>}
        <div className="recent-visit-darts">
          <button type="button" disabled={!manualTip || examples.length >= 20} onClick={addExample}>Diagnosebeispiel merken</button>
          <button type="button" disabled={!examples.length} onClick={downloadExamples}>Diagnose herunterladen ({examples.length})</button>
        </div>
        <p>Nach der Suche die echte Spitze anklicken, um sie für die Diagnose zu markieren. Der Export enthält nur Bilddifferenzen und Klickpositionen.</p>
      </div>
    </section>
  );
}
