import { useEffect, useRef, useState } from "react";
import { playDartFeedback, unlockCaller } from "./caller-playback";

export function usePlayFeedback(id: string | undefined, darts: number, visitIndex: number, score: number | undefined) {
  const previous = useRef<{ id: string | undefined; darts: number; visitIndex: number; score: number | undefined }>(undefined);
  const [flash, setFlash] = useState<{ id: string; key: string; score: number }>();

  useEffect(() => {
    const unlock = () => void unlockCaller().catch(() => undefined);
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    const before = previous.current;
    previous.current = { id, darts, visitIndex, score };
    if (id && before?.id === id && darts > before.darts) playDartFeedback(darts - before.darts);
    if (id && before?.id === id && score !== undefined && score >= 100 &&
      (before.visitIndex !== visitIndex || (before.score ?? 0) < 100)) {
      setFlash({ id, key: `${id}:${visitIndex}`, score });
    }
  }, [id, darts, visitIndex, score]);

  return flash?.id === id ? flash : undefined;
}
