import { useEffect, useRef, useState } from "react";
import { dartAtPoint, dartName, rings } from "./dartboard";
import { calibrateCamera } from "./offline-calibration";
import { detectDartEndpoints } from "./offline-detection";
import { captureCameraFrame, differenceImage, readCalibration } from "./offline-camera-tools";

import { suggestCameraHit, type CameraCandidate } from "./offline-camera-suggestion";

type Pair<T> = [T, T];
type Choice = number | "no-marker" | null;

interface ViewResult {
  candidates: CameraCandidate[];
  choice: Choice;
}

interface Example {
  actual: string;
  suggestion: ReturnType<typeof suggestCameraHit>;
  views: { camera: string; difference: string; width: number; height: number; view: ViewResult }[];
}

function inBoth<T>(items: Pair<T | null>): items is Pair<T> {
  return items[0] !== null && items[1] !== null;
}

function cameraName(device: MediaDeviceInfo | undefined, index: number) {
  return `Kamera ${index + 1}${device?.label ? ` · ${device.label}` : ""}`;
}

export function OfflineCameraPairTest() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [ids, setIds] = useState<Pair<string>>(["", ""]);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [results, setResults] = useState<Pair<ViewResult> | null>(null);
  const [actual, setActual] = useState("");
  const [examples, setExamples] = useState<Example[]>([]);
  const streams = useRef<MediaStream[]>([]);
  const videos = useRef<Pair<HTMLVideoElement | null>>([null, null]);
  const baseline = useRef<Pair<ImageData> | null>(null);
  const review = useRef<Pair<ImageData> | null>(null);
  const request = useRef(0);
  const suggestion = results && suggestCameraHit(results[0].candidates, results[1].candidates);
  const field = actual.trim().toUpperCase();
  const validField = /^(?:[SDT](?:[1-9]|1\d|20)|SB|DB|MISS)$/.test(field);
  const capture = (): Pair<ImageData | null> =>
    [captureCameraFrame(videos.current[0]), captureCameraFrame(videos.current[1])];

  useEffect(() => () => {
    request.current++;
    streams.current.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
  }, []);

  function stop() {
    request.current++;
    streams.current.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    streams.current = [];
    for (const video of videos.current) if (video) video.srcObject = null;
    baseline.current = null;
    review.current = null;
    setActive(false);
    setReady(false);
    setResults(null);
    setActual("");
  }

  async function discover() {
    setBusy(true);
    setMessage("");
    const id = ++request.current;
    try {
      if (!navigator.mediaDevices) throw new Error("Kamerazugriff benötigt localhost.");
      const permission = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      let found: MediaDeviceInfo[];
      try {
        found = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "videoinput" && device.deviceId);
      } finally {
        permission.getTracks().forEach((track) => track.stop());
      }
      if (request.current !== id) return;
      setDevices(found);
      const calibrated = found.filter((device) => readCalibration(device.deviceId).length > 0);
      setIds([calibrated[0]?.deviceId ?? "", calibrated[1]?.deviceId ?? ""]);
      if (calibrated.length < 2) setMessage("Kalibriere zuerst zwei Kameras im Einzeltest.");
    } catch (error) {
      if (request.current === id) setMessage(error instanceof Error ? error.message : "Kameras konnten nicht geladen werden.");
    } finally {
      if (request.current === id) setBusy(false);
    }
  }

  async function start() {
    stop();
    setBusy(true);
    setMessage("");
    const id = request.current;
    try {
      for (const [index, deviceId] of ids.entries()) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId } }, audio: false });
        const video = videos.current[index];
        if (id !== request.current || !video) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streams.current.push(stream);
        video.srcObject = stream;
      }
      setActive(true);
      setMessage("Warte auf beide Kamerabilder und speichere ein Vergleichsbild.");
    } catch (error) {
      if (id !== request.current) return;
      stop();
      setMessage(error instanceof Error ? error.message : "Die Kameras liessen sich nicht gleichzeitig öffnen.");
    } finally {
      setBusy(false);
    }
  }

  function takeBaseline() {
    const frames = capture();
    if (!inBoth(frames)) {
      setMessage("Die beiden Kamerabilder sind noch nicht bereit.");
      return;
    }
    baseline.current = frames;
    review.current = null;
    setResults(null);
    setActual("");
    setReady(true);
    setMessage("Wirf einen Dart und warte, bis er ruhig steckt.");
  }

  function detect() {
    const before = baseline.current;
    const after = capture();
    if (!before || !inBoth(after)) return;
    if (after.some((frame, index) => frame.width !== before[index].width || frame.height !== before[index].height)) {
      baseline.current = null;
      setReady(false);
      setMessage("Die Bildgrösse hat sich geändert. Speichere ein neues Vergleichsbild.");
      return;
    }
    const assess = (index: number): ViewResult => {
      const project = calibrateCamera(readCalibration(ids[index]));
      const candidates = detectDartEndpoints(before[index], after[index]).map((point) => {
        const position = project?.(point);
        const hit = position && dartAtPoint(position.x * rings.doubleOuter, position.y * rings.doubleOuter);
        return { point, position: position ?? null, field: position ? hit ? dartName(hit) : "MISS" : null };
      });
      return { candidates, choice: candidates.length ? null : "no-marker" };
    };
    review.current = after;
    setResults([assess(0), assess(1)]);
    setMessage("Wähle pro Kamera die sichtbare Spitze oder markiere, dass kein Kandidat passt.");
  }

  function choose(slot: number, choice: Choice) {
    if (!results) return;
    setResults(slot === 0 ? [{ ...results[0], choice }, results[1]] : [results[0], { ...results[1], choice }]);
  }

  function save() {
    const before = baseline.current;
    const after = review.current;
    if (!before || !after || !results || !suggestion || !validField || results.some((view) => view.choice === null) || examples.length >= 50) return;
    const names = ids.map((id) => {
      const index = devices.findIndex((device) => device.deviceId === id);
      return cameraName(devices[index], index);
    });
    const views = results.map((view, index) => ({
      camera: names[index], width: before[index].width, height: before[index].height,
      difference: differenceImage(before[index], after[index]) ?? "", view,
    }));
    setExamples((previous) => [...previous, { actual: field, suggestion, views }]);
    baseline.current = after;
    review.current = null;
    setResults(null);
    setActual("");
    setMessage("Wurf gemerkt. Beide Vergleichsbilder sind für den nächsten Dart bereit.");
  }

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 4, mode: "camera-pair", examples })], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "scuffed-darts-offline-kameravergleich.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="panel">
      <h2>Zwei-Kamera-Vergleich</h2>
      <p>Kalibriere beide Kameras vorher im Einzeltest. Nach jeder Bewertung dient dasselbe Bilderpaar als Vergleich für den nächsten Dart.</p>
      <div className="recent-visit-darts">
        {!active && <button type="button" disabled={busy} onClick={() => void discover()}>Kameras anzeigen</button>}
        {!active && <button type="button" className="primary" disabled={busy || ids[0] === ids[1] || ids.some((id) => !readCalibration(id).length)}
          onClick={() => void start()}>Beide Kameras öffnen</button>}
        {active && <button type="button" onClick={stop}>Kameras schliessen</button>}
      </div>
      <div className="setup-grid">
        {ids.map((id, slot) => (
          <div key={slot}>
            <label>Kamera {slot + 1}
              <select value={id} disabled={active || busy} onChange={(event) => {
                const selected = event.currentTarget.value;
                setIds(slot === 0 ? [selected, ids[1]] : [ids[0], selected]);
              }}>
                <option value="">Kamera wählen</option>
                {devices.map((device, index) => <option key={device.deviceId} value={device.deviceId}
                  disabled={ids[1 - slot] === device.deviceId || !readCalibration(device.deviceId).length}>
                  {cameraName(device, index)}
                </option>)}
              </select>
            </label>
            <div className="offline-camera-frame" hidden={!active}>
              <video autoPlay muted playsInline className="offline-camera-preview" ref={(video) => { videos.current[slot] = video; }} />
              {results?.[slot].candidates.map(({ point, field }, index) => (
                <button type="button" className="offline-tip-candidate" key={index}
                  aria-label={`Kandidat ${index + 1}, ${field ?? "ohne Wertung"}`}
                  aria-pressed={results[slot].choice === index}
                  style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
                  onClick={() => choose(slot, index)}>{index + 1}</button>
              ))}
            </div>
            {results && (
              <div className="recent-visit-darts">
                {results[slot].candidates.map(({ field }, index) => (
                  <button type="button" key={index} aria-pressed={results[slot].choice === index}
                    onClick={() => choose(slot, index)}>{index + 1} · {field ?? "–"}</button>
                ))}
                <button type="button" aria-pressed={results[slot].choice === "no-marker"} onClick={() => choose(slot, "no-marker")}>
                  Kein brauchbarer Marker
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {message && <p role="status">{message}</p>}
      {active && (
        <div className="recent-visit-darts">
          <button type="button" onClick={takeBaseline}>Vergleichsbilder speichern</button>
          <button type="button" disabled={!ready || Boolean(results)} onClick={detect}>Dart in beiden Bildern suchen</button>
        </div>
      )}
      {results && (
        <form onSubmit={(event) => { event.preventDefault(); save(); }}>
          {suggestion?.status === "agreement" ? (
            <div className="recent-visit-darts">
              <p>Gemeinsamer Vorschlag <strong>{suggestion.field}</strong> (Marker {suggestion.markers[0] + 1} und {suggestion.markers[1] + 1})</p>
              <button type="button" onClick={() => setActual(suggestion.field)}>Vorschlag als Trefferfeld ?bernehmen</button>
            </div>
          ) : (
            <p>{suggestion?.status === "no-marker"
              ? "Beide Kameras melden keine Marker. Pr?fe das tats?chliche Trefferfeld."
              : "Kein eindeutiger gemeinsamer Vorschlag. Pr?fe beide Kamerabilder und gib das Trefferfeld ein."}</p>
          )}
          <label>Echtes Trefferfeld
            <input value={actual} maxLength={4} placeholder="T19, S20, DB oder MISS" onChange={(event) => setActual(event.currentTarget.value)} />
          </label>
          <button type="submit" className="primary" disabled={!validField || results.some((view) => view.choice === null) || examples.length >= 50}>Wurf speichern</button>
        </form>
      )}
      <div className="recent-visit-darts">
        <button type="button" disabled={!examples.length} onClick={download}>Vergleich herunterladen ({examples.length}/50)</button>
      </div>
    </section>
  );
}
