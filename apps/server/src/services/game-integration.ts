import type { BoardUpdate } from "../adapters/autodarts-poller";
import { prepareAutodarts, resetAutodarts, startAutodarts, stopAutodarts } from "../adapters/autodarts";
import { isValidDart, type Dart, type X01State } from "@scuffed-darts/game-engine";

import {
  getBoardVisit,
  getMatchId,
  getMatchRevision,
  throwBoardDart,
  endBoardVisit,
} from "./game-service";

let processedThrows = 0;
let synchronized = false;
let matchRevision = 0;
let visitIndex = 0;
let latestBoardUpdate: BoardUpdate | null = null;
let manualVisit: { id: string | null; index: number } | null = null;
type BoardAction = "start" | "reset" | "stop" | "prepare";
let boardRequest: { action: BoardAction; promise: Promise<boolean> } | null = null;
let waitingForReady: "start" | "reset" | null = null;
let detectionStopped = false;
let preparationFailed = false;

const boardCommands = {
  start: startAutodarts,
  reset: async () => { await resetAutodarts(); return true; },
  stop: async () => { await stopAutodarts(); return true; },
  prepare: async () => { await prepareAutodarts(); return true; },
};

export function boardControlStatus() {
  if (boardRequest) {
    if (boardRequest.action === "prepare") return "preparing";
    if (boardRequest.action === "stop") return "stopping";
    return boardRequest.action === "start" ? "starting" : "resetting";
  }
  if (preparationFailed) return "error";
  if (detectionStopped) return "stopped";
  return waitingForReady ? "waiting" : null;
}

export function requestBoardControl(action: BoardAction): Promise<boolean> {
  if (boardRequest) {
    if (boardRequest.action === action && action !== "prepare") return boardRequest.promise;
    return boardRequest.promise.catch(() => undefined).then(() => requestBoardControl(action));
  }
  const promise = boardCommands[action]()
    .then((applied) => {
      if (action === "stop") {
        detectionStopped = true;
        preparationFailed = false;
        waitingForReady = null;
        synchronized = false;
      } else if (applied || action === "start" && detectionStopped) {
        if (action !== "reset") detectionStopped = false;
        preparationFailed = false;
        waitingForReady = action === "start" ? "start" : "reset";
        synchronized = false;
      }
      return applied;
    })
    .catch((error) => {
      if (action === "prepare") {
        synchronized = false;
        waitingForReady = null;
        preparationFailed = true;
      }
      throw error;
    })
    .finally(() => {
      boardRequest = null;
    });
  boardRequest = { action, promise };
  return promise;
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

export function noteManualDart(state: X01State) {
  noteManualBoardDart(state.history.length);
}

export function noteManualBoardDart(index: number) {
  const revision = getMatchRevision();
  manualVisit = { id: getMatchId(), index };
  if (
    matchRevision === revision && !synchronized && !boardRequest && !waitingForReady && !detectionStopped && !preparationFailed &&
    latestBoardUpdate?.connected && latestBoardUpdate.status === "throw" &&
    latestBoardUpdate.throws.length > 0
  ) {
    // The player supplied the missing dart. Start scoring after the observed board contents.
    processedThrows = latestBoardUpdate.throws.length;
    visitIndex = index;
    synchronized = true;
  }
}

export function hasManualDart(state: X01State) {
  return hasManualBoardDart(state.history.length, state.currentVisit.darts.length);
}

export function hasManualBoardDart(index: number, darts: number) {
  return manualVisit !== null && manualVisit.id === getMatchId() &&
    manualVisit.index === index && darts > 0;
}

export function processBoardUpdate(update: BoardUpdate) {
  if (boardRequest || detectionStopped || preparationFailed) return;

  const revision = getMatchRevision();
  if (revision !== matchRevision) {
    matchRevision = revision;
    processedThrows = 0;
    synchronized = false;
  }
  latestBoardUpdate = update;

  if (!update.connected) {
    synchronized = false;
    return;
  }

  const boardReady =
    update.status === "throw" &&
    update.throws.length === 0 &&
    (waitingForReady === "start" || update.event === "manualReset" || update.event === "takeoutFinished");

  const visit = getBoardVisit();
  if (!visit || visit.finished || visit.botTurn) {
    if (boardReady) waitingForReady = null;
    processedThrows = 0;
    synchronized = false;
    return;
  }

  if (boardReady) {
    if (
      processedThrows > 0 &&
      visitIndex === visit.visitIndex &&
      visit.darts.length > 0 &&
      (!waitingForReady || visit.completed)
    ) {
      visitIndex = endBoardVisit();
      console.log("[Game] Visit completed");
    } else {
      visitIndex = visit.visitIndex;
    }

    processedThrows = 0;
    waitingForReady = null;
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
      ...(boardThrow.position && { position: boardThrow.position }),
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
