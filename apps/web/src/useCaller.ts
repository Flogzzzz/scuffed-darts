import { useEffect, useRef, useState } from "react";
import { activityCues, callerEvents, callCues, type CallerActivity } from "./caller-events";
import { cancelCaller, enqueueCaller, unlockCaller } from "./caller-playback";
import { defaultCallerProfile } from "./caller-storage";

type CallerMatch = Parameters<typeof callerEvents>[1];
const enabledKey = "scuffed-darts.caller.enabled";
const fallbackKey = "scuffed-darts.caller.speech-fallback";
const profileKey = "scuffed-darts.caller.profile";

export function callerPreference(key: string, fallback: string) {
  try { return window.localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

export function saveCallerPreference(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* session-only */ }
}

function preference(key: string, defaultValue: boolean) {
  try {
    const saved = window.localStorage.getItem(key);
    return saved === null ? defaultValue : saved === "true";
  } catch {
    return defaultValue;
  }
}

export function useCaller(match: CallerMatch | null, activity: CallerActivity | null) {
  const [enabled, setEnabled] = useState(() => preference(enabledKey, false));
  const [speechFallback, setSpeechFallback] = useState(() => preference(fallbackKey, true));
  const [profileId, setProfileId] = useState(() => callerPreference(profileKey, defaultCallerProfile.id));
  const previous = useRef<CallerMatch | null>(null);
  const previousActivity = useRef<CallerActivity | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const unlock = () => void unlockCaller().catch(() => undefined);
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      cancelCaller();
    };
  }, [enabled]);

  useEffect(() => {
    const before = previous.current;
    const earlierActivity = previousActivity.current;
    previous.current = match;
    previousActivity.current = activity;
    if ((before?.matchId && before.matchId !== match?.matchId) ||
      (earlierActivity && (earlierActivity.mode !== activity?.mode ||
        (activity.mode !== "checkout" && earlierActivity.id !== activity.id)))) cancelCaller();
    if (match && enabled) {
      for (const event of callerEvents(before, match)) enqueueCaller(profileId, callCues(event), speechFallback);
    }
    if (activity && enabled) {
      const cues = activityCues(earlierActivity, activity);
      if (cues.length) enqueueCaller(profileId, cues, speechFallback);
    }
  }, [match, activity, enabled, speechFallback, profileId]);

  function changeEnabled(value: boolean) {
    if (value) void unlockCaller().catch(() => undefined);
    setEnabled(value);
    try { window.localStorage.setItem(enabledKey, String(value)); } catch { /* session-only */ }
  }

  function changeFallback(value: boolean) {
    setSpeechFallback(value);
    try { window.localStorage.setItem(fallbackKey, String(value)); } catch { /* session-only */ }
  }

  function changeProfile(value: string) {
    cancelCaller();
    setProfileId(value);
    saveCallerPreference(profileKey, value);
  }

  return { enabled, speechFallback, profileId, changeEnabled, changeFallback, changeProfile };
}
