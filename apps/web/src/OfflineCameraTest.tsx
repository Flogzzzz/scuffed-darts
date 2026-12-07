import { useEffect, useRef, useState } from "react";
import { dartAtPoint, dartName, rings, type DartHit, type DartPosition } from "./dartboard";
import { detectDartEndpoints } from "./offline-detection";
import { calibrateCamera, wireLandmarks as landmarks } from "./offline-calibration";
import { VisitDartboard } from "./VisitDartboard";
import { OfflineCameraPairTest } from "./OfflineCameraPairTest";
import { calibrationKey, captureCameraFrame, differenceImage, readCalibration } from "./offline-camera-tools";

interface DetectionExample {
  difference: string;
  width: number;
  height: number;
  expected?: DartPosition;
  field?: string;
  selectedCandidate?: number;
  predictedField?: string;
  verdict: "correct" | "wrong" | "manual" | "not-found";
  candidates: DartPosition[];
}

export function OfflineCameraTest() {
  const [paired, setPaired] = useState(false);
  return (
    <>
      <nav className="statistics-modes" aria-label="Offline-Kameratests">
        <button type="button" aria-pressed={!paired} onClick={() => setPaired(false)}>Einzelkamera</button>
        <button type="button" aria-pressed={paired} onClick={() => setPaired(true)}>Kameravergleich</button>
      </nav>
      {paired ? <OfflineCameraPairTest /> : <SingleCameraTest />}
    </>
  );
}

export function OfflineCameraCalibration() {
  return <SingleCameraTest calibrationOnly />;
}

function SingleCameraTest({ calibrationOnly = false }: { calibrationOnly?: boolean }) {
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
  const [hasDetection, setHasDetection] = useState(false);
  const detectedFrames = useRef<{ before: ImageData; after: ImageData } | null>(null);
  const [manualMode, setManualMode] = useState(false);
  const [manualTip, setManualTip] = useState<DartPosition | null>(null);
  const [selectedCandidate, setSelectedCandidate] = useState<{ number: number; field: string } | null>(null);
  const [rejected, setRejected] = useState(false);
  const [actualField, setActualField] = useState("");
  const [examples, setExamples] = useState<DetectionExample[]>([]);

  const actualLabel = actualField.trim().toUpperCase();
  const actualValid = !actualLabel || /^(?:[SDT](?:[1-9]|1\d|20)|SB|DB|MISS)$/.test(actualLabel);

  function clearVerdict() {
    setManualMode(false);
    setManualTip(null);
    setSelectedCandidate(null);
    setRejected(false);
    setActualField("");
  }

  function addExample(verdict: DetectionExample["verdict"]) {
    const frames = detectedFrames.current;
    if (!frames || !actualValid || examples.length >= 100) return;
    const difference = differenceImage(frames.before, frames.after);
    if (!difference) return;
    setExamples((previous) => [...previous, {
      difference, width: frames.before.width, height: frames.before.height,
      expected: manualTip ?? undefined,
      field: actualLabel || (verdict === "correct" ? selectedCandidate?.field
        : manualTip && hit ? dartName(hit) : undefined),
      candidates, selectedCandidate: selectedCandidate?.number, predictedField: selectedCandidate?.field,
      verdict,
    }]);
    prepareDetection(frames.after);
    setDetectionStatus("Wurf gemerkt. Das Vergleichsbild für den nächsten Dart ist bereit.");
  }

  function downloadExamples() {
    const file = new Blob([JSON.stringify({ version: 2, examples })], { type: "application/json" });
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
    setHasDetection(false);
    clearVerdict();
    setHasBaseline(false);
    setCandidates([]);
    setDetectionStatus("");
  }

  function prepareDetection(frame = captureCameraFrame(video.current)) {
    if (!frame) {
      setDetectionStatus("Das Kamerabild ist noch nicht bereit.");
      return;
    }
    baseline.current = frame;
    detectedFrames.current = null;
    setHasDetection(false);
    clearVerdict();
    setHasBaseline(true);
    setCandidates([]);
    setHit(null);
    setDetectionStatus("Wirf jetzt genau einen Dart und warte, bis er ruhig steckt.");
  }

  function detect() {
    const frame = captureCameraFrame(video.current);
    if (!frame || !baseline.current) return;
    if (frame.width !== baseline.current.width || frame.height !== baseline.current.height) {
      resetDetection();
      setDetectionStatus("Die Bildgrösse hat sich geändert. Speichere ein neues Vergleichsbild.");
      return;
    }
    detectedFrames.current = { before: baseline.current, after: frame };
    setHasDetection(true);
    clearVerdict();
    setHit(null);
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

  const nextLandmark = landmarks[points.length];
  const calibrationPrompt = nextLandmark &&
    `Punkt ${points.length + 1}/${landmarks.length}. Klicke auf die Kreuzung zwischen ${nextLandmark.fields.join(" und ")} am ${nextLandmark.ring}.`;

  function selectPoint(point: DartPosition, candidateNumber?: number) {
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
    if (candidateNumber === undefined && detectedFrames.current && !manualMode) return;
    const position = project?.(point);
    if (!position) return;
    setManualTip(candidateNumber === undefined && detectedFrames.current ? point : null);
    const dart = dartAtPoint(position.x * rings.doubleOuter, position.y * rings.doubleOuter);
    const scored = dart ? { ...dart, position } : { segment: 0, multiplier: 0 };
    setHit(scored);
    if (candidateNumber !== undefined) {
      setSelectedCandidate({ number: candidateNumber, field: dartName(scored) });
      setRejected(false);
      setActualField("");
    } else if (selectedCandidate) setRejected(true);
  }

  return (
    <section className="panel">
      <h2>{calibrationOnly ? "Offline-Kalibrierung" : "Offline-Kameratest"}</h2>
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
        <p role="status">{collecting && nextLandmark
          ? calibrationPrompt
          : project ? "Klicke im Kamerabild auf eine Dartspitze oder ein Segment, um die lokale Wertung zu pr?fen."
            : "Die Kalibrierpunkte liegen ung?nstig. Kalibriere erneut."}</p>
        {!collecting && project && <p>{points.length === landmarks.length ? "Drahtkalibrierung" : "Bisherige Kalibrierung"} mit {points.length} Punkten aktiv.</p>}
        <div className="setup-grid">
          <div className="offline-camera-frame">
          <video autoPlay muted playsInline ref={video} className="offline-camera-preview"
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              selectPoint({ x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height });
            }} />
            {collecting && points.map((point, index) => (
              <span className="offline-calibration-point" key={index} aria-hidden="true"
                style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}>{index + 1}</span>
            ))}
            {manualTip && <span className="offline-tip-manual" aria-hidden="true"
              style={{ left: `${manualTip.x * 100}%`, top: `${manualTip.y * 100}%` }}>+</span>}
            {!manualMode && candidates.map((candidate, index) => (
              <button key={index} type="button" className="offline-tip-candidate"
                aria-label={`Kandidat ${index + 1} als Dartspitze wählen`}
                style={{ left: `${candidate.x * 100}%`, top: `${candidate.y * 100}%` }}
                aria-pressed={selectedCandidate?.number === index + 1 && !manualTip}
                onClick={() => selectPoint(candidate, index + 1)}>{index + 1}</button>
            ))}
          </div>
          <div>
            <VisitDartboard darts={collecting && nextLandmark ? [{ segment: nextLandmark.fields[0], multiplier: 1, position: nextLandmark.position }] : hit ? [hit] : []} camera={false} disabled />
            {hit && <p role="status"><strong>{dartName(hit)}</strong> · {hit.segment * hit.multiplier} Punkte</p>}
          </div>
        </div>
        <div className="recent-visit-darts">
          {collecting && points.length > 0 && (
            <button type="button" onClick={() => setPoints((previous) => previous.slice(0, -1))}>Letzten Punkt zur?cknehmen</button>
          )}
          {collecting && (
            <button type="button" onClick={() => {
              setPoints(readCalibration(deviceId));
              setCollecting(false);
              setNotice("");
            }}>Kalibrierung abbrechen</button>
          )}
          <button type="button" onClick={() => { setPoints([]); setCollecting(true); setHit(null); setNotice(""); resetDetection(); }}>Drahtkalibrierung starten</button>
          {!calibrationOnly && <button type="button" disabled={!project} onClick={() => prepareDetection()}>Vergleichsbild speichern</button>}
          {!calibrationOnly && <button type="button" disabled={!hasBaseline} onClick={detect}>Dart suchen</button>}
        </div>
        {!calibrationOnly && <>
        {detectionStatus && <p role="status">{detectionStatus}</p>}
        <p>Speichere nach der Dartentnahme ein neues Vergleichsbild.</p>
        {hasDetection && (
          <div className="recent-visit-darts">
            <button type="button" onClick={() => {
              const nextMode = !manualMode;
              clearVerdict();
              setManualMode(nextMode);
              setHit(null);
            }}>{manualMode ? "Kandidaten wieder anzeigen" : "Kein Kandidat stimmt"}</button>
            {manualMode && <p role="status">Klicke auf die echte Spitze im Bild.</p>}
          </div>
        )}
        {selectedCandidate && !rejected && (
          <div className="recent-visit-darts">
            <button type="button" className="primary" disabled={examples.length >= 100} onClick={() => addExample("correct")}>Wertung stimmt</button>
            <button type="button" onClick={() => { setRejected(true); setManualMode(true); }}>Wertung falsch</button>
          </div>
        )}
        {(rejected || manualTip) && (
          <div>
            {rejected && <p>Klicke bei Bedarf die echte Spitze an oder gib das richtige Feld ein.</p>}
            <label>
              Echtes Feld (optional)
              <input value={actualField} placeholder="T19, DB oder MISS" maxLength={4} onChange={(event) => setActualField(event.target.value)} />
            </label>
            <button type="button" disabled={!actualValid || examples.length >= 100}
              onClick={() => addExample(selectedCandidate ? "wrong" : candidates.length ? "manual" : "not-found")}>Diagnose merken</button>
          </div>
        )}
        {!candidates.length && hasDetection && !manualMode && (
          <button type="button" disabled={examples.length >= 100} onClick={() => addExample("not-found")}>Kein Treffer merken</button>
        )}
        <div className="recent-visit-darts">
          <button type="button" disabled={!examples.length} onClick={downloadExamples}>Diagnose herunterladen ({examples.length}/100)</button>
        </div>
        </>}
      </div>
    </section>
  );
}
