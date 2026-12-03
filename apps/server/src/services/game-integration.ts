import type { BoardUpdate } from "../adapters/autodarts-poller";
import { resetAutodarts } from "../adapters/autodarts";
import { isValidDart, type Dart, type X01State } from "@scuffed-darts/game-engine";

import {
  getBoardVisit,
  getMatchRevision,
  throwBoardDart,
  endBoardVisit,
} from "./game-service";

let processedThrows = 0;
let synchronized = false;
let matchRevision = 0;
let visitIndex = 0;
let resetRequest: Promise<void> | null = null;
let waitingForReset = false;

export function boardResetStatus() {
  return resetRequest ? "resetting" : waitingForReset ? "waiting" : null;
}

export function requestBoardReset() {
  if (resetRequest) return resetRequest;
  resetRequest = resetAutodarts()
    .then(() => {
      waitingForReset = true;
      synchronized = false;
    })
    .finally(() => {
      resetRequest = null;
    });
  return resetRequest;
}

export function reconcileCorrectedVisit(before: X01State, after: X01State) {
  if (
    matchRevision !== getMatchRevision() ||
    visitIndex !== after.history.length ||
    before.history.length !== after.history.length ||
    before.finished || after.finished
  ) return;
  const removedDarts = before.currentVisit.darts.length - after.currentVisit.darts.length;
  processedThrows = Math.max(0, processedThrows - Math.max(0, removedDarts));
}

export function processBoardUpdate(update: BoardUpdate) {
  if (resetRequest) return;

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

  const boardReady =
    update.status === "throw" &&
    update.throws.length === 0 &&
    (update.event === "manualReset" || update.event === "takeoutFinished");

  const visit = getBoardVisit();
  if (!visit || visit.finished || visit.botTurn) {
    if (boardReady) waitingForReset = false;
    processedThrows = 0;
    synchronized = false;
    return;
  }

  if (boardReady) {
    if (
      processedThrows > 0 &&
      visitIndex === visit.visitIndex &&
      visit.darts.length > 0 &&
      (!waitingForReset || visit.completed)
    ) {
      visitIndex = endBoardVisit();
      console.log("[Game] Visit completed");
    } else {
      visitIndex = visit.visitIndex;
    }

    processedThrows = 0;
    waitingForReset = false;
    synchronized = true;
    return;
  }

  // After a gap, wait for a confirmed reset before accepting more darts.
  if (!synchronized || visitIndex !== visit.visitIndex) {
    return;
  }

  // Neue Darts verarbeiten.
  for (
    let i = processedThrows;
    i < update.throws.length;
    i++
  ) {
    if (getBoardVisit()?.completed !== false) break;

    const boardThrow = update.throws[i];

    const dart: Dart = {
      segment: boardThrow.segmentNumber,
      multiplier: boardThrow.multiplier as Dart["multiplier"],
    };

    if (isValidDart(dart)) {
      throwBoardDart(dart);
    } else {
      console.warn("[Game] Unbekannter Board-Treffer als Miss erfasst:", boardThrow.segment);
      throwBoardDart({ segment: 0, multiplier: 0 });
    }
    processedThrows++;

    console.log(
      "[Game] Dart:",
      boardThrow.segment,
      "| Score:",
      boardThrow.score
    );
  }
}
