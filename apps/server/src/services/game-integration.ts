import type { BoardUpdate } from "../adapters/autodarts-poller";
import type { Dart } from "@scuffed-darts/game-engine";

import {
  getGameState,
  getMatchRevision,
  throwDart,
  endVisit,
} from "./game-service";

let processedThrows = 0;
let synchronized = false;
let matchRevision = 0;
let visitIndex = 0;

export function processBoardUpdate(update: BoardUpdate) {
  const revision = getMatchRevision();
  if (revision !== matchRevision) {
    matchRevision = revision;
    processedThrows = 0;
    synchronized = false;
  }

  if (!update.connected) {
    synchronized = false;
    return;
  }

  const game = getGameState();

  if (!game || game.finished) {
    processedThrows = 0;
    synchronized = false;
    return;
  }

  const boardReady =
    update.status === "throw" &&
    update.throws.length === 0 &&
    update.event === "manualReset";

  if (boardReady) {
    if (
      processedThrows > 0 &&
      visitIndex === game.history.length &&
      game.currentVisit.darts.length > 0
    ) {
      visitIndex = endVisit().history.length;
      console.log("[Game] Visit completed");
    } else {
      visitIndex = game.history.length;
    }

    processedThrows = 0;
    synchronized = true;
    return;
  }

  // After a gap, wait for a confirmed reset before accepting more darts.
  if (!synchronized || visitIndex !== game.history.length) {
    return;
  }

  // Neue Darts verarbeiten.
  for (
    let i = processedThrows;
    i < update.throws.length;
    i++
  ) {
    const state = getGameState();

    if (!state || state.finished) break;

    if (state.currentVisit.completed) {
      processedThrows++;
      continue;
    }

    const boardThrow = update.throws[i];

    const dart: Dart = {
      segment: boardThrow.segmentNumber,
      multiplier: boardThrow.multiplier as Dart["multiplier"],
    };

    throwDart(dart);
    processedThrows++;

    console.log(
      "[Game] Dart:",
      boardThrow.segment,
      "| Score:",
      boardThrow.score
    );
  }
}
