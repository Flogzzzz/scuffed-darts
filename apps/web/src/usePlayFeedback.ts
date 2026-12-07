import { useEffect, useRef, useState } from "react";
import { playDartFeedback, unlockCaller } from "./caller-playback";

export function usePlayFeedback(id: string | undefined, darts: number, visitIndex: number, score: number | undefined) {
  const previous = useRef<{ id: string | undefined; darts: number; visitIndex: number; score: number | undefined }>(undefined);
  const [flash, setFlash] = useState<{ id: string; key: string; visitIndex: number; score: number }>();

  useEffect(() => {
    const unlock = () => void unlockCaller().catch(() => undefined);
    window.addEventListener("click", unlock, true);
    window.addEventListener("keydown", unlock, true);
    return () => {
      window.removeEventListener("click", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    };
  }, []);

  useEffect(() => {
    const before = previous.current;
    previous.current = { id, darts, visitIndex, score };
    if (id && before?.id === id && darts > before.darts) void playDartFeedback(darts - before.darts);
    if (id && before?.id === id && score !== undefined && score >= 100 &&
      (before.visitIndex !== visitIndex || (before.score ?? 0) < 100)) {
      setFlash({ id, key: `${id}:${visitIndex}`, visitIndex, score });
    }
  }, [id, darts, visitIndex, score]);

  useEffect(() => {
    if (!flash) return;
    const timeout = window.setTimeout(() => setFlash(undefined), 3600);
    return () => window.clearTimeout(timeout);
  }, [flash]);

  return flash?.id === id && flash?.visitIndex === visitIndex && score === flash.score ? flash : undefined;
}
