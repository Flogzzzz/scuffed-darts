import { useEffect, useRef, useState } from "react";
import { callerPhrases, ordinalText, playerCallerKey, scoreText, type CallerPhrase } from "./caller-events";
import { callerMicrophones, microphoneLevel } from "./caller-microphone";
import { previewCallerClip, previewSystemVoice } from "./caller-playback";
import { callerClipKeys, createCallerProfile, defaultCallerProfile, deleteCallerClip, listCallerProfiles, saveCallerClip } from "./caller-storage";
import { callerPreference, saveCallerPreference, type useCaller } from "./useCaller";

type Category = "scores" | "phrases" | "ordinals" | "players";
const microphoneKey = "scuffed-darts.caller.microphone";
const processingKey = "scuffed-darts.caller.microphone-processing";

export function CallerSettings({ caller, names }: { caller: ReturnType<typeof useCaller>; names: string[] }) {
  const [category, setCategory] = useState<Category>("scores");
  const [score, setScore] = useState(60);
  const [phrase, setPhrase] = useState<CallerPhrase>("game-on");
  const [ordinal, setOrdinal] = useState(1);
  const [player, setPlayer] = useState("player:1");
  const [keys, setKeys] = useState<string[]>([]);
  const [profiles, setProfiles] = useState([defaultCallerProfile]);
  const [profilesLoaded, setProfilesLoaded] = useState(false);
  const [clipsLoadedFor, setClipsLoadedFor] = useState("");
  const [profileName, setProfileName] = useState("");
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState(() => callerPreference(microphoneKey, ""));
  const [processing, setProcessing] = useState(() => callerPreference(processingKey, "false") === "true");
  const [activeMicrophone, setActiveMicrophone] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [draft, setDraft] = useState<Blob | null>(null);
  const [previewBlocked, setPreviewBlocked] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const media = useRef<MediaRecorder | null>(null);
  const preview = useRef<HTMLAudioElement | null>(null);
  const levelMeter = useRef<HTMLMeterElement | null>(null);
  const stopMeter = useRef<(() => void) | undefined>(undefined);
  const requestId = useRef(0);
  const { profileId } = caller;
  const clipsReady = clipsLoadedFor === profileId;
  const playerNames = new Map(names.map((name) => [playerCallerKey(name), name]));
  for (const key of keys) {
    if (key.startsWith("name:") && !playerNames.has(key)) playerNames.set(key, key.slice(5));
  }
  if (player.startsWith("name:") && !playerNames.has(player)) playerNames.set(player, player.slice(5));

  const clipKey = category === "scores" ? `score:${score}`
    : category === "phrases" ? phrase
      : category === "ordinals" ? `ordinal:${ordinal}` : player;
  const spokenText = category === "scores" ? scoreText(score)
    : category === "phrases" ? callerPhrases[phrase]
      : category === "ordinals" ? ordinalText(ordinal)
        : playerNames.get(player) ?? `Player ${player.split(":")[1]}`;
  const existing = keys.includes(clipKey);
  const editingLocked = busy || draft !== null;
  const clips = keys.flatMap((key) => {
    const [kind, value] = key.split(":");
    if (category === "scores" && kind === "score") return [{ key, label: value, order: Number(value) }];
    if (category === "ordinals" && kind === "ordinal") return [{ key, label: ordinalText(Number(value)), order: Number(value) }];
    if (category === "players" && (kind === "player" || kind === "name")) {
      return [{ key, label: playerNames.get(key) ?? `Spielerplatz ${value}`, order: 0 }];
    }
    if (category === "phrases" && Object.hasOwn(callerPhrases, key)) {
      return [{ key, label: callerPhrases[key as CallerPhrase], order: 0 }];
    }
    return [];
  }).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));

  useEffect(() => {
    let mounted = true;
    const refresh = () => void callerMicrophones().then((devices) => {
      if (mounted) setMicrophones(devices);
    }).catch(() => undefined);
    refresh();
    const devices = navigator.mediaDevices;
    devices?.addEventListener("devicechange", refresh);
    void listCallerProfiles().then((saved) => {
      if (mounted) {
        setProfiles(saved);
        setProfilesLoaded(true);
      }
    }).catch(() => {
      if (mounted) setError("Die Caller-Profile konnten nicht geladen werden.");
    });
    return () => {
      mounted = false;
      devices?.removeEventListener("devicechange", refresh);
      requestId.current = requestId.current + 1;
      stopMeter.current?.();
      stopMeter.current = undefined;
      media.current?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    void callerClipKeys(profileId).then((saved) => {
      if (mounted) {
        setKeys(saved);
        setClipsLoadedFor(profileId);
      }
    }).catch(() => {
      if (mounted) setError("Der lokale Aufnahmespeicher ist nicht erreichbar.");
    });
    return () => {
      mounted = false;
    };
  }, [profileId]);

  useEffect(() => {
    const audio = preview.current;
    if (!draft || !audio) return;
    const url = URL.createObjectURL(draft);
    let current = true;
    audio.src = url;
    void audio.play().catch(() => {
      if (current) setPreviewBlocked(true);
    });
    return () => {
      current = false;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
    };
  }, [draft]);

  function clearFeedback() {
    setError("");
    setNotice("");
  }

  async function save(key: string, clip: Blob) {
    if (!clip.size) throw new Error("Die Aufnahme enthält kein Audio.");
    await saveCallerClip(profileId, key, clip);
    setKeys((previous) => previous.includes(key) ? previous : [...previous, key]);
    setNotice("Ansage gespeichert.");
  }

  async function record() {
    clearFeedback();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Die Mikrofonaufnahme ist hier nicht verfügbar. Öffne die App über localhost oder wähle eine Audiodatei.");
      return;
    }

    setBusy(true);
    const id = ++requestId.current;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          echoCancellation: processing,
          noiseSuppression: processing,
          autoGainControl: processing,
          channelCount: { ideal: 1 },
          sampleRate: { ideal: 48000 },
        },
      });
      if (id !== requestId.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 128_000 });
      const track = stream.getAudioTracks()[0];
      setActiveMicrophone(track?.label || "Mikrofon");
      function release() {
        recorder.stream.getTracks().forEach((item) => item.stop());
        stopMeter.current?.();
        stopMeter.current = undefined;
      }
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        if (id !== requestId.current) return;
        requestId.current++;
        release();
        media.current = null;
        setRecording(false);
        setBusy(false);
        setError("Die Aufnahme ist fehlgeschlagen.");
      };
      recorder.onstop = () => {
        if (id !== requestId.current) return;
        release();
        media.current = null;
        setRecording(false);
        const clip = new Blob(chunks, { type: recorder.mimeType });
        if (clip.size) {
          setPreviewBlocked(false);
          setDraft(clip);
        } else setError("Die Aufnahme enthält kein Audio.");
        setBusy(false);
      };
      recorder.start();
      media.current = recorder;
      setRecording(true);
      try {
        stopMeter.current = microphoneLevel(stream, (level) => {
          if (levelMeter.current) levelMeter.current.value = level;
        });
      } catch { /* Recording still works. */ }
      void callerMicrophones().then((devices) => {
        if (id === requestId.current) setMicrophones(devices);
      }).catch(() => undefined);
    } catch (failure) {
      stream?.getTracks().forEach((track) => track.stop());
      if (id !== requestId.current) return;
      setBusy(false);
      const unavailable = failure instanceof DOMException && ["NotFoundError", "OverconstrainedError"].includes(failure.name);
      setError(unavailable
        ? "Das ausgewählte Mikrofon ist nicht verfügbar. Prüfe den Anschluss oder wähle ein anderes Gerät."
        : "Mikrofon konnte nicht geöffnet werden. Prüfe die Browserfreigabe oder lade eine Audiodatei.");
    }
  }

  async function operate(action: () => Promise<void>) {
    clearFeedback();
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setError((error as Error).message || "Die Ansage konnte nicht verarbeitet werden.");
    } finally {
      setBusy(false);
    }
  }

  function selectClip(key: string) {
    clearFeedback();
    if (category === "scores") setScore(Number(key.slice(6)));
    if (category === "ordinals") setOrdinal(Number(key.slice(8)));
    if (category === "phrases") setPhrase(key as CallerPhrase);
    if (category === "players") setPlayer(key);
  }

  function reviewAndSave(advance: boolean) {
    if (!draft) return;
    preview.current?.pause();
    void operate(async () => {
      await save(clipKey, draft);
      setDraft(null);
      if (advance) setScore(score + 1);
    });
  }

  function activateProfile(id: string) {
    setClipsLoadedFor("");
    setKeys([]);
    caller.changeProfile(id);
  }

  return (
    <div className="caller-settings">
      <label className="training-checkbox">
        <input type="checkbox" checked={caller.enabled} onChange={(event) => caller.changeEnabled(event.target.checked)} />
        Caller für Spiele und Training aktivieren
      </label>
      <label className="training-checkbox">
        <input type="checkbox" checked={caller.speechFallback} onChange={(event) => caller.changeFallback(event.target.checked)} />
        Englische Systemstimme für fehlende Ansagen
      </label>
      <div className="recent-visit-darts">
        <button type="button" disabled={editingLocked} onClick={() => void operate(async () => {
          await previewSystemVoice();
          setNotice("Testansage abgespielt.");
        })}>Englische Stimme testen</button>
      </div>
      <fieldset className="caller-recordings" disabled={editingLocked || !profilesLoaded}>
        <legend>Caller-Profile</legend>
        <label>
          Aktives Profil
          <select value={profileId} onChange={(event) => {
            clearFeedback();
            activateProfile(event.target.value);
          }}>
            {!profiles.some((profile) => profile.id === profileId) && <option value={profileId} disabled>Profil nicht verfügbar</option>}
            {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
          </select>
        </label>
        <form className="caller-profile-form" onSubmit={(event) => {
          event.preventDefault();
          void operate(async () => {
            const profile = await createCallerProfile(profileName);
            setProfiles((previous) => [...previous, profile]);
            setProfileName("");
            activateProfile(profile.id);
            setNotice("Caller-Profil erstellt und aktiviert.");
          });
        }}>
          <label>
            Neues Profil
            <input value={profileName} maxLength={60} onChange={(event) => setProfileName(event.target.value)} />
          </label>
          <button type="submit" disabled={!profileName.trim()}>Profil erstellen</button>
        </form>
      </fieldset>
      <fieldset className="caller-recordings" disabled={busy}>
        <legend>Mikrofon</legend>
        <label>
          Eingabegerät
          <select value={deviceId} onChange={(event) => {
            setDeviceId(event.target.value);
            saveCallerPreference(microphoneKey, event.target.value);
            clearFeedback();
          }}>
            <option value="">Systemstandard</option>
            {deviceId && !microphones.some((device) => device.deviceId === deviceId) &&
              <option value={deviceId}>Gespeichertes Mikrofon · nicht sichtbar</option>}
            {microphones.map((device, index) => (
              <option key={device.deviceId} value={device.deviceId}>{device.label || `Mikrofon ${index + 1}`}</option>
            ))}
          </select>
        </label>
        <label className="training-checkbox">
          <input type="checkbox" checked={processing} onChange={(event) => {
            setProcessing(event.target.checked);
            saveCallerPreference(processingKey, String(event.target.checked));
          }} />
          Rausch- und Echounterdrückung sowie automatische Pegelanpassung
        </label>
        <button type="button" disabled={!navigator.mediaDevices?.getUserMedia} onClick={() => void operate(async () => {
          const id = ++requestId.current;
          let stream: MediaStream | undefined;
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (id !== requestId.current) return;
            const devices = await callerMicrophones();
            if (id === requestId.current) {
              setMicrophones(devices);
              setNotice("Mikrofonliste aktualisiert.");
            }
          } catch {
            throw new Error("Mikrofone konnten nicht geladen werden. Prüfe die Browserfreigabe und den Anschluss.");
          } finally {
            stream?.getTracks().forEach((track) => track.stop());
          }
        })}>Mikrofone anzeigen</button>
      </fieldset>
      <fieldset className="caller-recordings" disabled={editingLocked || !clipsReady || !profiles.some((profile) => profile.id === profileId)}>
        <legend>Eigene Ansagen</legend>
        <div className="setup-grid">
          <label>
            Kategorie
            <select value={category} onChange={(event) => { setCategory(event.target.value as Category); clearFeedback(); }}>
              <option value="scores">Aufnahmepunkte</option>
              <option value="phrases">Spielansagen</option>
              <option value="ordinals">Leg-Reihenfolge</option>
              <option value="players">Spielernamen</option>
            </select>
          </label>
          {category === "scores" && (
            <label>
              Score · {keys.filter((key) => typeof key === "string" && key.startsWith("score:")).length}/181 aufgenommen
              <select value={score} onChange={(event) => { setScore(Number(event.target.value)); clearFeedback(); }}>
                {Array.from({ length: 181 }, (_, points) => (
                  <option key={points} value={points}>{points}{keys.includes(`score:${points}`) ? " · aufgenommen" : ""}</option>
                ))}
              </select>
            </label>
          )}
          {category === "phrases" && (
            <label>
              Ansage
              <select value={phrase} onChange={(event) => { setPhrase(event.target.value as CallerPhrase); clearFeedback(); }}>
                {Object.entries(callerPhrases).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          )}
          {category === "ordinals" && (
            <label>
              Leg-Nummer
              <input type="number" min={1} value={ordinal} onChange={(event) => {
                setOrdinal(Math.max(1, Math.floor(Number(event.target.value))));
                clearFeedback();
              }} />
            </label>
          )}
          {category === "players" && (
            <label>
              Spielername oder Platz
              <select value={player} onChange={(event) => { setPlayer(event.target.value); clearFeedback(); }}>
                {[1, 2, 3, 4].map((slot) => <option key={slot} value={`player:${slot}`}>Spielerplatz {slot}</option>)}
                {Array.from(playerNames, ([key, name]) => <option key={key} value={key}>{name}</option>)}
              </select>
            </label>
          )}
        </div>
        <p className="caller-prompt"><strong>Einsprechen</strong> <span>{spokenText}</span></p>
        <label className="caller-upload">
          Eigene Audiodatei laden
          <input type="file" accept="audio/*" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void operate(() => save(clipKey, file));
          }} />
        </label>
      </fieldset>
      {draft ? (
        <section className="caller-review" aria-label="Aufnahme überprüfen">
          <strong role="status">Neue Aufnahme · {spokenText}</strong>
          <audio ref={preview} controls aria-label="Vorschau der neuen Aufnahme" />
          {previewBlocked && <p>Starte die Vorschau mit der Wiedergabetaste.</p>}
          <div className="caller-review-actions">
            <button type="button" className="primary" disabled={busy} onClick={() => reviewAndSave(false)}>Aufnahme speichern</button>
            <button type="button" disabled={busy} onClick={() => {
              preview.current?.pause();
              setDraft(null);
              void record();
            }}>Neu aufnehmen</button>
            {category === "scores" && score < 180 && (
              <button type="button" disabled={busy} onClick={() => reviewAndSave(true)}>Speichern und weiter zu {score + 1}</button>
            )}
            <button type="button" disabled={busy} onClick={() => { setDraft(null); clearFeedback(); }}>Verwerfen</button>
          </div>
        </section>
      ) : <div className="recent-visit-darts">
        {recording ? (
          <button type="button" className="primary" onClick={() => {
            if (media.current?.state === "recording") media.current.stop();
            setRecording(false);
          }}>Stopp und anhören</button>
        ) : (
          <button type="button" className="primary" disabled={busy || !clipsReady || !profiles.some((profile) => profile.id === profileId)} onClick={() => void record()}>
            {existing ? "Neu aufnehmen" : "Aufnehmen"}
          </button>
        )}
        <button type="button" disabled={busy || !clipsReady || !existing} onClick={() => void operate(() => previewCallerClip(profileId, clipKey))}>Anhören</button>
        <button type="button" disabled={busy || !clipsReady || !existing} onClick={() => void operate(async () => {
          await deleteCallerClip(profileId, clipKey);
          setKeys((previous) => previous.filter((key) => key !== clipKey));
          setNotice("Ansage gelöscht.");
        })}>Löschen</button>
        {category === "scores" && (
          <button type="button" disabled={busy || score === 180} onClick={() => { setScore(score + 1); clearFeedback(); }}>Nächster Score</button>
        )}
      </div>}
      {recording && (
        <div className="caller-meter">
          <strong role="status">Aufnahme läuft mit {activeMicrophone}</strong>
          <label>Eingangspegel <meter ref={levelMeter} min={0} max={1} low={0.05} high={0.95} optimum={0.5} value={0} /></label>
        </div>
      )}
      {notice && <p className="online" role="status">{notice}</p>}
      {error && <p className="offline" role="alert">{error}</p>}
      {clipsReady && (
        <fieldset className="caller-recordings" disabled={editingLocked}>
          <legend>Gespeicherte Aufnahmen · {keys.length} im Profil</legend>
          {clips.length === 0 ? <p>In dieser Kategorie sind noch keine Ansagen gespeichert.</p> : (
            <ul className="caller-clip-list" aria-label="Aufnahmen in dieser Kategorie">
              {clips.map(({ key, label }) => (
                <li key={key}>
                  <button type="button" aria-pressed={key === clipKey} onClick={() => selectClip(key)}>{label}</button>
                  <button type="button" aria-label={`${label} anhören`} onClick={() => void operate(() => previewCallerClip(profileId, key))}>Anhören</button>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
      )}
    </div>
  );
}
