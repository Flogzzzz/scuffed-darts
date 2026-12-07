import { useLayoutEffect, useRef, useState } from "react";
import { CallerSettings } from "./CallerSettings";
import type { useCaller } from "./useCaller";

const themes = [
  { id: "classic", label: "Klassisch", description: "Dunkel mit grünem Akzent" },
  { id: "arena", label: "Arena", description: "Nachtblau mit goldenem Akzent" },
  { id: "light", label: "Hell", description: "Heller Hintergrund mit blauem Akzent" },
  { id: "scuffed", label: "Scuffed", description: "Dartclub-Look mit orangen Akzenten und Kachelbildern" },
] as const;

type Theme = typeof themes[number]["id"];
const storageKey = "scuffed-darts.theme";
const scoreDefaults = ["#28d780", "#ffda34", "#f52c36"];
const scoreAnchors = ["100 Punkte", "140 Punkte", "180 Punkte"];
const scoreColorKey = "scuffed-darts.score-colors";

function savedScoreColors(): string[] {
  try {
    const colors: unknown = JSON.parse(window.localStorage.getItem(scoreColorKey) ?? "null");
    if (Array.isArray(colors) && colors.length === 3 && colors.every((color) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color))) return colors;
  } catch { /* Use the defaults when storage is unavailable. */ }
  return scoreDefaults;
}

function savedTheme(): Theme {
  try {
    const saved = window.localStorage.getItem(storageKey);
    return themes.find((theme) => theme.id === saved)?.id ?? "classic";
  } catch {
    return "classic";
  }
}

interface Props {
  caller: ReturnType<typeof useCaller>;
  names: string[];
  profiles: { id: string; name: string }[];
  mainProfileId: string;
  onMainProfileChange: (id: string) => void;
}

export function ThemeSettings({ caller, names, profiles, mainProfileId, onMainProfileChange }: Props) {
  const [selected, setSelected] = useState(savedTheme);
  const [section, setSection] = useState<"theme" | "caller" | "scores" | "profile">("theme");
  const [scoreColors, setScoreColors] = useState(savedScoreColors);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = selected;
    try {
      window.localStorage.setItem(storageKey, selected);
    } catch {
      // The theme still applies for this session when storage is unavailable.
    }
  }, [selected]);

  useLayoutEffect(() => {
    ["low", "medium", "high"].forEach((stop, index) => {
      document.documentElement.style.setProperty(`--score-${stop}`, scoreColors[index]);
    });
    try { window.localStorage.setItem(scoreColorKey, JSON.stringify(scoreColors)); } catch { /* Session only. */ }
  }, [scoreColors]);

  return (
    <>
      <button className="settings-button" type="button" aria-haspopup="dialog" onClick={() => {
        dialog.current?.showModal();
        setOpen(true);
      }}>
        Einstellungen
      </button>
      <dialog className={`theme-dialog${section === "caller" ? " caller-dialog" : ""}`} ref={dialog} aria-labelledby="settings-title" onClose={() => setOpen(false)}>
        <h2 id="settings-title">Einstellungen</h2>
        <nav className="statistics-modes settings-sections" aria-label="Einstellungsbereiche">
          <button type="button" aria-pressed={section === "theme"} onClick={() => setSection("theme")}>Farbschema</button>
          <button type="button" aria-pressed={section === "caller"} onClick={() => setSection("caller")}>Caller</button>
          <button type="button" aria-pressed={section === "scores"} onClick={() => setSection("scores")}>100+ Farben</button>
          <button type="button" aria-pressed={section === "profile"} onClick={() => setSection("profile")}>Hauptprofil</button>
        </nav>
        {section === "theme" ? (
          <fieldset className="theme-options">
            <legend>Farbschema</legend>
            {themes.map((theme) => (
              <label key={theme.id} className="theme-option">
                <input
                  type="radio"
                  name="theme"
                  value={theme.id}
                  checked={selected === theme.id}
                  onChange={() => setSelected(theme.id)}
                />
                <span className="theme-preview" data-theme={theme.id} aria-hidden="true"><i /></span>
                <span>
                  <strong>{theme.label}</strong>
                  <span>{theme.description}</span>
                </span>
              </label>
            ))}
          </fieldset>
        ) : section === "profile" ? (
          <label>
            Hauptprofil für Spieler 1 in X01
            <select value={mainProfileId} onChange={(event) => onMainProfileChange(event.currentTarget.value)}>
              <option value="">Kein Hauptprofil</option>
              {profiles.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        ) : section === "scores" ? (
          <fieldset className="theme-options">
            <legend>Farbverlauf für 100+ Aufnahmen</legend>
            {scoreColors.map((color, index) => (
              <label className="score-color-option" key={scoreAnchors[index]}>
                {scoreAnchors[index]}
                <input type="color" value={color} onChange={(event) => {
                  const value = event.currentTarget.value;
                  setScoreColors((previous) => previous.map((item, slot) => slot === index ? value : item));
                }} />
              </label>
            ))}
            <div className="score-color-preview" aria-hidden="true" />
            <button type="button" onClick={() => setScoreColors(scoreDefaults)}>Standardfarben wiederherstellen</button>
          </fieldset>
        ) : open && <CallerSettings caller={caller} names={names} />}
        <form method="dialog" className="actions">
          <button type="submit" className="primary">Schliessen</button>
        </form>
      </dialog>
    </>
  );
}
