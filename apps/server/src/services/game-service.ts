import { randomUUID } from "node:crypto";
import {
  X01Engine,
  type X01Config,
  type Dart,
  type X01State,
} from "@scuffed-darts/game-engine";
import type { PlayerStore } from "./player-store";

let game: X01Engine | null = null;
let matchRevision = 0;
let matchProfiles: { matchId: string; store: PlayerStore; ids: (string | null)[] } | null = null;

export function startGame(
  config: X01Config,
  profiles?: { store: PlayerStore; ids: (string | null)[] }
) {
  game = new X01Engine(config);
  matchProfiles = profiles ? { ...profiles, matchId: randomUUID() } : null;
  matchRevision++;
  return game.getState();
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
  return updateMatch((engine) => engine.endVisit());
}

export function undo() {
  return updateMatch((engine) => engine.undo());
}

export function correctDart(index: number, dart: Dart) {
  return updateMatch((engine) => engine.correctDart(index, dart));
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
