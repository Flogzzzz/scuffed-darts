import { useEffect, useRef, useState } from "react";
import type { DartHit } from "./dartboard";
import { playDartFeedback, playTurnFeedback, unlockCaller } from "./caller-playback";

interface Feedback {
  id?: string | undefined;
  darts: number;
  recent: readonly DartHit[];
  visitIndex: number;
  score?: number | undefined;
  matchId?: string | undefined;
  turn?: string | undefined;
  turnReady: boolean;
}

export function usePlayFeedback({ id, darts, recent, visitIndex, score, matchId, turn, turnReady }: Feedback) {
  const previous = useRef<{ id: string | undefined; darts: number; visitIndex: number; score: number | undefined }>(undefined);
  const previousTurn = useRef<{ matchId?: string | undefined; turn?: string | undefined; pending: boolean }>(undefined);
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
    const newDarts = id && before?.id === id ? Math.min(3, Math.max(0, darts - before.darts)) : 0;
    if (newDarts) {
      const latest = recent.slice(-newDarts).map(({ segment, multiplier }) => segment === 20 && multiplier === 3);
      void playDartFeedback([...Array<boolean>(newDarts - latest.length).fill(false), ...latest]);
    }
    const lastTurn = previousTurn.current;
    const pending = Boolean(matchId && turn && lastTurn?.matchId === matchId &&
      (lastTurn.turn !== turn || lastTurn.pending));
    if (pending && turnReady) void playTurnFeedback(newDarts > 0);
    previousTurn.current = { matchId, turn, pending: pending && !turnReady };
    if (id && before?.id === id && score !== undefined && score >= 100 &&
      (before.visitIndex !== visitIndex || (before.score ?? 0) < 100)) {
      setFlash({ id, key: `${id}:${visitIndex}`, visitIndex, score });
    }
  }, [id, darts, recent, visitIndex, score, matchId, turn, turnReady]);

  useEffect(() => {
    if (!flash) return;
    const timeout = window.setTimeout(() => setFlash(undefined), 3600);
    return () => window.clearTimeout(timeout);
  }, [flash]);

  return flash?.id === id && flash?.visitIndex === visitIndex && score === flash.score ? flash : undefined;
}
