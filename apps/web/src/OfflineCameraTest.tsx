import { useEffect, useRef, useState } from "react";
import { dartAtPoint, dartName, rings, type DartHit, type DartPosition } from "./dartboard";
import { calibrateCamera } from "./offline-calibration";
import { VisitDartboard } from "./VisitDartboard";

const landmarks = ["D20", "D6", "D3", "D11"];

export function OfflineCameraTest() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [points, setPoints] = useState<DartPosition[]>([]);
  const [hit, setHit] = useState<DartHit | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const request = useRef(0);
  const project = calibrateCamera(points);

  function stop() {
    request.current += 1;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setActive(false);
  }

  useEffect(() => () => {
    request.current += 1;
    stream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function start() {
    stop();
    setBusy(true);
    setError("");
    const id = request.current;
    try {
      if (!navigator.mediaDevices) throw new Error("Kamera benötigt localhost und Browserzugriff.");
      const next = await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId } } : true,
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
      setDeviceId(next.getVideoTracks()[0]?.getSettings().deviceId ?? "");
      setPoints([]);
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

  function selectPoint(point: DartPosition) {
    if (points.length < 4) {
      setPoints([...points, point]);
      return;
    }
    const position = project?.(point);
    if (!position) return;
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
            stop();
            setDeviceId(event.target.value);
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
        <p role="status">{points.length < 4
          ? `Klicke auf die Mitte des Felds ${landmarks[points.length]} genau am äusseren Doppelring.`
          : project ? "Klicke im Kamerabild auf eine Dartspitze oder ein Segment, um die lokale Wertung zu prüfen."
            : "Die Kalibrierpunkte liegen ungünstig. Kalibriere erneut."}</p>
        <div className="setup-grid">
          <video autoPlay muted playsInline ref={video} className="offline-camera-preview"
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              selectPoint({ x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height });
            }} />
          <div>
            <VisitDartboard darts={hit ? [hit] : []} camera={false} disabled />
            {hit && <p role="status"><strong>{dartName(hit)}</strong> · {hit.segment * hit.multiplier} Punkte</p>}
          </div>
        </div>
        <button type="button" onClick={() => { setPoints([]); setHit(null); }}>Neu kalibrieren</button>
      </div>
    </section>
  );
}
