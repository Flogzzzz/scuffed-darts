import { randomUUID } from "node:crypto";
import {
  X01Engine,
  CricketEngine,
  isValidDart,
  type X01Config,
  type Dart,
  type DartPosition,
  type X01State,
} from "@scuffed-darts/game-engine";
import type { PlayerStore } from "./player-store";
import { chooseBotBullPosition, chooseBotDart, type MatchBot } from "./bot-player";
import { BullOff } from "./bull-off";
import { Training121, type Training121Config } from "./training-121";
import { AroundTheCock, type AroundMode } from "./around-the-cock";
import { RandomCheckout, type RandomCheckoutConfig } from "./random-checkout";

let game: X01Engine | null = null;
let matchRevision = 0;
let matchId: string | null = null;
let matchBots: readonly (MatchBot | null)[] = [];
let matchProfiles: { matchId: string; store: PlayerStore; ids: (string | null)[] } | null = null;
let training: Training121 | RandomCheckout | null = null;
let around: AroundTheCock | null = null;
let cricket: CricketEngine | null = null;
let bullOff: BullOff | null = null;
const botMatchCheckoutDelay = 2500;
let botMatchCheckout: { revision: number; visitIndex: number; until: number } | undefined;
type TrainingProfile = { store: PlayerStore; id: string };
let trainingProfile: (TrainingProfile & { sessionId: string }) | null = null;

export function startGame(
  config: X01Config,
  profiles?: { store: PlayerStore; ids: (string | null)[] },
  bots: readonly (MatchBot | null)[] = [],
  withBullOff = false
) {
  game = new X01Engine(config);
  bullOff = withBullOff && config.players.length > 1 ? new BullOff(config.players.length) : null;
  training = null;
  around = null;
  cricket = null;
  trainingProfile = null;
  matchId = randomUUID();
  matchProfiles = profiles ? { ...profiles, matchId } : null;
  matchBots = bots;
  matchRevision++;
  return game.getState();
}

export function startTraining(config: Training121Config, profile?: TrainingProfile) {
  return startCheckoutTraining(new Training121(config), profile);
}

export function startRandomCheckout(config: RandomCheckoutConfig, profile?: TrainingProfile) {
  return startCheckoutTraining(new RandomCheckout(config), profile);
}

function startCheckoutTraining(session: Training121 | RandomCheckout, profile?: TrainingProfile) {
  game = session.newTargetEngine();
  bullOff = null;
  training = session;
  around = null;
  cricket = null;
  trainingProfile = profile ? { ...profile, sessionId: randomUUID() } : null;
  matchId = randomUUID();
  matchProfiles = null;
  matchBots = [];
  matchRevision++;
  return game.getState();
}

export function startAround(mode: AroundMode, playerName: string, bull: boolean, profile?: TrainingProfile) {
  around = new AroundTheCock(mode, playerName, bull);
  bullOff = null;
  cricket = null;
  game = null;
  training = null;
  trainingProfile = profile ? { ...profile, sessionId: randomUUID() } : null;
  matchId = randomUUID();
  matchProfiles = null;
  matchBots = [];
  matchRevision++;
  return around.snapshot();
}

export function getAround() {
  return around && { ...around.snapshot(), matchId };
}

export function startCricket(names: readonly [string, string]) {
  clearActiveGame();
  cricket = new CricketEngine(names);
  matchId = randomUUID();
  return { ...cricket.snapshot(), matchId };
}

export function getCricket() {
  return cricket && { ...cricket.snapshot(), matchId };
}

export function stopCricket(expectedMatchId: string) {
  if (!cricket || matchId !== expectedMatchId) return false;
  clearActiveGame();
  return true;
}

export function getTraining(state: X01State) {
  return training?.variant === "121" ? training.snapshot(state) : undefined;
}

export function getRandomCheckout(state: X01State) {
  return training?.variant === "random-checkout" ? training.snapshot(state) : undefined;
}

export function isCheckoutTraining() {
  return training !== null;
}

export function finishRandomCheckout() {
  const session = training;
  const state = getGameState();
  if (session?.variant !== "random-checkout" || !state) return null;
  if (state.currentVisit.completed) endVisit();
  const result = session.result();
  stopTraining("random-checkout");
  return result;
}

export function stopTraining(mode: "121" | "around" | "random-checkout") {
  if (mode === "around" ? !around : training?.variant !== mode) return;
  clearActiveGame();
}

export function stopGame(expectedMatchId: string) {
  const current = getGameState();
  if (!current || current.finished || training || matchId !== expectedMatchId) return false;
  clearActiveGame();
  return true;
}

function clearActiveGame() {
  training = null;
  around = null;
  cricket = null;
  bullOff = null;
  trainingProfile = null;
  matchProfiles = null;
  matchBots = [];
  game = null;
  matchId = null;
  matchRevision++;
}

export function getBoardVisit() {
  if (bullOff?.active) {
    const visit = bullOff.snapshot();
    return { finished: false, completed: visit.dart !== null, darts: visit.dart ? [visit.dart] : [],
      visitIndex: visit.visitIndex, botTurn: Boolean(matchBots[visit.playerIndex]) };
  }
  if (cricket) return { ...cricket.snapshot(), botTurn: false };
  const drill = getAround();
  if (drill) return { ...drill, botTurn: false };
  const state = getGameState();
  if (!state) return null;
  return {
    finished: state.finished,
    completed: state.currentVisit.completed,
    darts: state.currentVisit.darts,
    visitIndex: state.history.length,
    botTurn: isBotTurn(state),
  };
}

export function throwBoardDart(dart: Dart) {
  if (bullOff?.active) bullOff.throw(dart);
  else if (cricket) cricket.throwDart(dart);
  else if (around) around.throwDart(dart);
  else throwDart(dart);
}

export function endBoardVisit() {
  if (bullOff?.active) {
    bullOff.finishHuman();
    return advanceBullOff();
  }
  if (cricket) return cricket.endVisit();
  if (!around) return endVisit().history.length;
  const visit = around.snapshot();
  if (visit.target === null && trainingProfile) {
    const { store, sessionId, id } = trainingProfile;
    store.saveTraining(sessionId, id, `around-${visit.mode}${visit.bull ? "-bull" : ""}`, visit.dartsThrown);
  }
  around.endVisit();
  return visit.visitIndex + 1;
}

export function getBullOff() { return bullOff?.snapshot(); }

export function isBulling() { return bullOff?.active === true; }

function advanceBullOff() {
  const result = bullOff?.snapshot();
  if (!result || result.winnerIndex === null) return result?.visitIndex ?? 0;
  if (game) {
    game = new X01Engine(game.getState().config, result.winnerIndex);
    matchRevision++;
  }
  return 0;
}

export function confirmBullThrow(expectedMatchId: string, visitIndex: number, distance?: number | null, position?: DartPosition) {
  if (!bullOff?.active || expectedMatchId !== matchId || bullOff.snapshot().visitIndex !== visitIndex ||
    matchBots[bullOff.activePlayerIndex]) return false;
  if (position) bullOff.finishPosition(position);
  else if (!bullOff.finishHuman(distance)) return false;
  advanceBullOff();
  return true;
}

export function getAlternateGame() {
  const cricket = getCricket();
  const around = getAround();
  return cricket ? { cricket } : around ? { around } : null;
}

export function editAlternateDart(target: { matchId: string; visitIndex: number; dartIndex: number; expectedDart: Dart | null; dart: Dart }) {
  const mode = cricket ?? around;
  const visit = mode?.snapshot();
  if (!mode || !visit || visit.finished || target.matchId !== matchId || target.visitIndex !== visit.visitIndex) return false;
  if (!isValidDart(target.dart)) throw new Error("Ungültiger Dart-Treffer.");
  const previous = visit.darts[target.dartIndex];
  if (target.expectedDart === null) {
    if (visit.completed || target.dartIndex !== visit.darts.length) return false;
    mode.throwDart(target.dart);
  } else {
    if (previous?.segment !== target.expectedDart.segment || previous.multiplier !== target.expectedDart.multiplier) return false;
    mode.correctDart(target.dartIndex, target.dart);
  }
  return true;
}

export function getMatchId() {
  return matchId;
}

export function getBotPlayerIds() {
  return matchBots.flatMap((bot, index) => bot ? [index] : []);
}

export function isBotTurn(state: X01State) {
  return !state.finished && Boolean(matchBots[state.activePlayerIndex]);
}

function winsMatchWithCurrentCheckout(state: X01State) {
  const player = state.players[state.activePlayerIndex];
  return state.currentVisit.checkout &&
    player.legs + 1 >= state.config.legsToWinSet && player.sets + 1 >= state.config.setsToWinMatch;
}

export function playBotStep(now = performance.now()) {
  if (bullOff?.active) {
    const bot = matchBots[bullOff.activePlayerIndex];
    if (bot) {
      bullOff.finishPosition(chooseBotBullPosition(bot));
      advanceBullOff();
    }
    return;
  }
  const state = getGameState();
  if (!state || state.finished) return;
  const bot = matchBots[state.activePlayerIndex];
  if (!bot) return;

  if (state.currentVisit.completed) {
    if (winsMatchWithCurrentCheckout(state)) {
      const visitIndex = state.history.length;
      if (botMatchCheckout?.revision !== matchRevision || botMatchCheckout.visitIndex !== visitIndex) {
        botMatchCheckout = { revision: matchRevision, visitIndex, until: now + botMatchCheckoutDelay };
      }
      if (now < botMatchCheckout.until) return;
    }
    endVisit();
    return;
  }

  const form = bot.formByLeg?.(state.set, state.leg) ?? bot;
  const remaining = state.players[state.activePlayerIndex].remaining;
  const checkout = remaining <= Math.max(50, form.averageMax + 10)
    ? getCheckoutRecommendations()[0] ?? []
    : [];
  const next = throwDart(chooseBotDart(state, form, checkout));
  if (winsMatchWithCurrentCheckout(next)) {
    botMatchCheckout = { revision: matchRevision, visitIndex: next.history.length, until: now + botMatchCheckoutDelay };
  }
}

function updateMatch(action: (engine: X01Engine) => X01State) {
  if (isBulling()) throw new Error("Schliesse zuerst das Ausbullen ab.");
  if (!game) throw new Error("No active game");
  const engine = game;
  const profiles = matchProfiles;
  if (!profiles) return action(engine);

  return engine.transaction(() => {
    const wasFinished = engine.getState().finished;
    const state = action(engine);
    if (state.finished || wasFinished) {
      profiles.store.saveMatch(profiles.matchId, profiles.ids, state);
    }
    return state;
  });
}

export function getMatchRevision() {
  return matchRevision;
}

export function getGameState() {
  return game?.getState() ?? null;
}

export function throwDart(dart: Dart) {
  if (isBulling()) throw new Error("Schliesse zuerst das Ausbullen ab.");
  if (!game) {
    throw new Error("No active game");
  }

  return game.throwDart(dart);
}

export function endVisit() {
  if (!game || !training) return updateMatch((engine) => engine.endVisit());
  const session = training;
  const engine = game;
  const profile = trainingProfile;
  return engine.transaction(() => {
    const state = engine.endVisit();
    const next = session.endVisit(state, profile
      ? (darts, bestCheckout) => profile.store.saveTraining(profile.sessionId, profile.id, session.variant, darts, bestCheckout)
      : undefined);
    if (!next) return state;
    game = next;
    matchId = randomUUID();
    return next.getState();
  });
}

export function undo() {
  if (trainingProfile && training) throw new Error("Undo ist im gespeicherten Checkout-Training nicht verfügbar.");
  return updateMatch((engine) => engine.undo());
}

export function correctDart(index: number, dart: Dart, preservePlayerAssignments = false) {
  return updateMatch((engine) => {
    if (training) {
      const history = engine.getState().history;
      const completedDarts = history.reduce((total, visit) => total + visit.darts.length, 0);
      if (index < completedDarts) throw new Error("Im Checkout-Training kannst du Darts der laufenden Aufnahme korrigieren.");
    }
    if (!preservePlayerAssignments) return engine.correctDart(index, dart);
    return engine.transaction(() => {
      const before = engine.getState();
      const after = engine.correctDart(index, dart);
      if (
        before.history.some((visit, i) => visit.playerId !== after.history[i]?.playerId) ||
        (!before.finished && before.currentVisit.darts.length > 0 &&
          before.currentVisit.playerId !== after.currentVisit.playerId)
      ) {
        throw new Error("Diese Korrektur würde bereits geworfene Darts einem anderen Spieler zuordnen.");
      }
      return after;
    });
  });
}

export function getGameStatistics() {
  if (!game) return [];

  return game.getState().players.map(player => ({
    playerId: player.id,
    name: player.name,
    ...game!.getStatistics(player.id),
  }));
}

export function getCheckoutRecommendations() {
  if (isBulling()) return [];
  return game?.getCheckoutRecommendations() ?? [];
}
