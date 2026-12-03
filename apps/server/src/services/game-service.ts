import { randomUUID } from "node:crypto";
import {
  X01Engine,
  type X01Config,
  type Dart,
  type X01State,
} from "@scuffed-darts/game-engine";
import type { PlayerStore } from "./player-store";
import { chooseBotDart, type BotDefinition } from "./bot-player";
import { Training121, type Training121Config } from "./training-121";
import { AroundTheCock, type AroundMode } from "./around-the-cock";

let game: X01Engine | null = null;
let matchRevision = 0;
let matchId: string | null = null;
let matchBots: readonly (BotDefinition | null)[] = [];
let matchProfiles: { matchId: string; store: PlayerStore; ids: (string | null)[] } | null = null;
let training: Training121 | null = null;
let around: AroundTheCock | null = null;
type TrainingProfile = { store: PlayerStore; id: string };
let trainingProfile: (TrainingProfile & { sessionId: string }) | null = null;

export function startGame(
  config: X01Config,
  profiles?: { store: PlayerStore; ids: (string | null)[] },
  bots: readonly (BotDefinition | null)[] = []
) {
  game = new X01Engine(config);
  training = null;
  around = null;
  trainingProfile = null;
  matchId = randomUUID();
  matchProfiles = profiles ? { ...profiles, matchId } : null;
  matchBots = bots;
  matchRevision++;
  return game.getState();
}

export function startTraining(config: Training121Config, profile?: TrainingProfile) {
  const session = new Training121(config);
  game = session.newTargetEngine();
  training = session;
  around = null;
  trainingProfile = profile ? { ...profile, sessionId: randomUUID() } : null;
  matchId = randomUUID();
  matchProfiles = null;
  matchBots = [];
  matchRevision++;
  return game.getState();
}

export function startAround(mode: AroundMode, playerName: string, profile?: TrainingProfile) {
  around = new AroundTheCock(mode, playerName);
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
  return around?.snapshot();
}

export function getTraining(state: X01State) {
  return training?.snapshot(state);
}

export function stopTraining(mode: "121" | "around") {
  if (mode === "121" ? !training : !around) return;
  training = null;
  around = null;
  trainingProfile = null;
  game = null;
  matchId = null;
  matchRevision++;
}

export function getBoardVisit() {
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
  if (around) around.throwDart(dart);
  else throwDart(dart);
}

export function endBoardVisit() {
  if (!around) return endVisit().history.length;
  const visit = around.snapshot();
  if (visit.target > 20 && trainingProfile) {
    const { store, sessionId, id } = trainingProfile;
    store.saveTraining(sessionId, id, `around-${visit.mode}`, visit.dartsThrown);
  }
  around.endVisit();
  return visit.visitIndex + 1;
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

export function playBotStep() {
  const state = getGameState();
  if (!state || state.finished) return;
  const bot = matchBots[state.activePlayerIndex];
  if (!bot) return;

  if (state.currentVisit.completed) {
    endVisit();
    return;
  }

  const remaining = state.players[state.activePlayerIndex].remaining;
  const checkout = remaining <= Math.max(50, bot.averageMax + 10)
    ? getCheckoutRecommendations()[0] ?? []
    : [];
  throwDart(chooseBotDart(state, bot, checkout));
}

function updateMatch(action: (engine: X01Engine) => X01State) {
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
      ? (darts, bestCheckout) => profile.store.saveTraining(profile.sessionId, profile.id, "121", darts, bestCheckout)
      : undefined);
    if (!next) return state;
    game = next;
    matchId = randomUUID();
    return next.getState();
  });
}

export function undo() {
  if (trainingProfile && training) throw new Error("Undo ist im gespeicherten 121-Training nicht verfügbar.");
  return updateMatch((engine) => engine.undo());
}

export function correctDart(index: number, dart: Dart, preservePlayerAssignments = false) {
  return updateMatch((engine) => {
    if (training) {
      const history = engine.getState().history;
      const completedDarts = history.reduce((total, visit) => total + visit.darts.length, 0);
      if (index < completedDarts) throw new Error("Im 121-Training kannst du Darts der laufenden Aufnahme korrigieren.");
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
  return game?.getCheckoutRecommendations() ?? [];
}
