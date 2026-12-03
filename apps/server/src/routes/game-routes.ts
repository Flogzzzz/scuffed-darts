import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { PlayerStore } from "../services/player-store";
import type { BotDefinition } from "../services/bot-player";
import { reconcileCorrectedVisit } from "../services/game-integration";
import type {
  X01Config,
  Dart,
} from "@scuffed-darts/game-engine";

import {
  startGame,
  getGameState,
  throwDart,
  endVisit,
  undo,
  correctDart,
  getGameStatistics,
  getCheckoutRecommendations,
  getBotPlayerIds,
  getMatchId,
  getTraining,
  startTraining,
  stopTraining,
  startAround,
  getAround,
  isBotTurn,
} from "../services/game-service";

const profileName = z.object({ name: z.string().trim().min(1).max(60) });
const profileIds = z.array(z.uuid().nullable()).min(1).max(4);
const botIds = z.array(z.string().nullable()).min(1).max(4);
const trainingConfig = z.object({
  visits: z.number().int().min(1).max(5),
  checkpointMode: z.enum(["none", "full", "light"]),
  replaceMatchId: z.uuid().optional(),
  playerId: z.uuid().optional(),
});
const aroundConfig = z.object({
  mode: z.enum(["single", "multi"]),
  replaceMatchId: z.uuid().optional(),
  playerId: z.uuid().optional(),
});
const correctionDart = z.object({
  segment: z.number().int(),
  multiplier: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
});
const correction = z.union([
  z.object({ index: z.number().int().nonnegative(), dart: correctionDart }),
  z.object({
    matchId: z.uuid(),
    visitIndex: z.number().int().nonnegative(),
    dartIndex: z.number().int().nonnegative(),
    expectedDart: correctionDart,
    dart: correctionDart,
  }),
]);

function dashboardState(state: NonNullable<ReturnType<typeof getGameState>>) {
  return {
    ...state,
    matchId: getMatchId(),
    training: getTraining(state),
    checkouts: isBotTurn(state) ? [] : getCheckoutRecommendations(),
    botPlayerIds: getBotPlayerIds(),
  };
}

export async function gameRoutes(
  app: FastifyInstance,
  options: { playerStore?: PlayerStore; bots?: ReadonlyMap<string, BotDefinition> } = {}
) {
  const store = options.playerStore;
  function profileFor(id?: string) {
    if (!id || !store) return undefined;
    const name = store.nameFor(id);
    if (name) return { store, id, name };
  }

  app.get("/api/bots", async () => [...(options.bots?.values() ?? [])]);
  app.post("/api/training/121/start", async (request, reply) => {
    const parsed = trainingConfig.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Wähle 1 bis 5 Aufnahmen und einen gültigen Checkpoint-Modus." });
    }
    const { replaceMatchId, playerId, ...config } = parsed.data;
    const current = getGameState();
    if (current && !current.finished && !getTraining(current) && replaceMatchId !== getMatchId()) {
      return reply.code(409).send({ error: "Ein X01-Match läuft bereits." });
    }
    const profile = profileFor(playerId);
    if (playerId && !profile) return reply.code(404).send({ error: "Spielerprofil wurde nicht gefunden." });
    return dashboardState(startTraining(config, profile));
  });
  app.post("/api/training/121/stop", async () => {
    stopTraining("121");
    return null;
  });

  app.post("/api/training/around/start", async (request, reply) => {
    const parsed = aroundConfig.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Wähle Single oder Multi." });
    const current = getGameState();
    if (current && !current.finished && !getTraining(current) && parsed.data.replaceMatchId !== getMatchId()) {
      return reply.code(409).send({ error: "Ein X01-Match läuft bereits." });
    }
    const profile = profileFor(parsed.data.playerId);
    if (parsed.data.playerId && !profile) return reply.code(404).send({ error: "Spielerprofil wurde nicht gefunden." });
    return startAround(parsed.data.mode, profile?.name ?? "Gast", profile);
  });
  app.post("/api/training/around/stop", async () => {
    stopTraining("around");
    return null;
  });

  if (store) {
    app.get("/api/players", async () => store.list());

    app.get<{ Params: { id: string } }>("/api/players/:id/training-statistics", async (request, reply) => {
      const details = store.trainingDetails(request.params.id);
      return details ?? reply.code(404).send({ error: "Spielerprofil wurde nicht gefunden." });
    });

    app.get<{ Params: { id: string } }>("/api/players/:id/statistics", async (request, reply) => {
      const details = store.details(request.params.id);
      return details ?? reply.code(404).send({ error: "Spielerprofil wurde nicht gefunden." });
    });

    app.delete<{ Params: { id: string } }>("/api/players/:id/statistics", async (request, reply) => {
      const details = store.resetStatistics(request.params.id);
      return details ?? reply.code(404).send({ error: "Spielerprofil wurde nicht gefunden." });
    });

    app.post("/api/players", async (request, reply) => {
      const body = profileName.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({ error: "Gib einen Spielernamen mit 1 bis 60 Zeichen ein." });
      }
      const player = store.create(body.data.name);
      if (!player) {
        return reply.code(409).send({ error: "Ein Spieler mit diesem Namen besteht bereits." });
      }
      return reply.code(201).send(player);
    });
  }

  app.post<{ Body: X01Config & { localPlayerIds?: unknown; botPlayerIds?: unknown } }>(
    "/api/game/start",
    async (request, reply) => {
      try {
        const { localPlayerIds, botPlayerIds, ...config } = request.body;
        if (localPlayerIds === undefined && botPlayerIds === undefined) return startGame(config);
        const count = config.players?.length;
        if (!Array.isArray(config.players) || count < 1 || count > 4) {
          return reply.code(400).send({ error: "Wähle ein bis vier Spieler." });
        }
        const ids = localPlayerIds === undefined ? Array<null>(count).fill(null) : profileIds.parse(localPlayerIds);
        const selectedBots = botPlayerIds === undefined ? Array<null>(count).fill(null) : botIds.parse(botPlayerIds);
        if (ids.length !== count || selectedBots.length !== count) {
          return reply.code(400).send({ error: "Die Spielerauswahl passt nicht zur Anzahl Spieler." });
        }

        const selected = ids.filter((id) => id !== null);
        if (selected.length && (!store || new Set(selected).size !== selected.length)) {
          return reply.code(400).send({ error: "Wähle für jeden Platz ein eigenes lokales Profil." });
        }

        const bots = selectedBots.map((id, index) => {
          if (id === null) return null;
          if (ids[index] !== null) throw new Error("Wähle pro Platz einen Bot oder ein Spielerprofil.");
          const bot = options.bots?.get(id);
          if (!bot) throw new Error("Der gewählte Bot wurde nicht gefunden.");
          return bot;
        });
        const players = ids.map((id, index) => {
          const bot = bots[index];
          if (bot) return bot.name;
          if (id === null) return config.players[index];
          const name = store?.nameFor(id);
          if (!name) throw new Error("Das gewählte Spielerprofil wurde nicht gefunden.");
          return name;
        });
        const state = startGame({ ...config, players }, store && selected.length ? { store, ids } : undefined, bots);
        return botPlayerIds === undefined ? state : { ...state, matchId: getMatchId(), botPlayerIds: getBotPlayerIds() };
      } catch (error) {
        return reply.code(400).send({
          error: (error as Error).message,
        });
      }
    }
  );

  app.get<{ Querystring: { includeCheckouts?: string } }>(
    "/api/game/state",
    async (request) => {
      const state = getGameState();
      if (request.query.includeCheckouts === "true") {
        const around = getAround();
        if (around) return { around };
        if (state) return dashboardState(state);
      }
      return state;
    }
  );

  app.post<{ Body: Dart }>(
    "/api/game/throw",
    async (request, reply) => {
      try {
        const state = getGameState();
        if (state && isBotTurn(state)) return reply.code(409).send({ error: "Ein Bot ist am Zug." });
        throwDart(request.body);
        return getGameState();
      } catch (error) {
        return reply.code(400).send({
          error: (error as Error).message,
        });
      }
    }
  );

  app.post("/api/game/end-visit", async (request, reply) => {
    try {
        const state = getGameState();
        if (state && isBotTurn(state)) return reply.code(409).send({ error: "Ein Bot ist am Zug." });
      endVisit();
      return getGameState();
    } catch (error) {
      return reply.code(400).send({
        error: (error as Error).message,
      });
    }
  });

  app.post("/api/game/undo", async (request, reply) => {
    try {
      undo();
      return getGameState();
    } catch (error) {
      return reply.code(400).send({
        error: (error as Error).message,
      });
    }
  });

  app.post(
    "/api/game/correct",
    async (request, reply) => {
      try {
        const body = correction.parse(request.body);
        const before = getGameState();
        if (!before) return reply.code(400).send({ error: "Kein aktives Match vorhanden." });
        if ("index" in body) {
          const state = correctDart(body.index, body.dart);
          reconcileCorrectedVisit(before, state);
          return state;
        }

        const visit = before.history[body.visitIndex] ??
          (!before.finished && body.visitIndex === before.history.length ? before.currentVisit : undefined);
        const previous = visit?.darts[body.dartIndex];
        if (
          body.matchId !== getMatchId() || !visit || !previous ||
          previous.segment !== body.expectedDart.segment || previous.multiplier !== body.expectedDart.multiplier
        ) {
          return reply.code(409).send({ error: "Der Treffer hat sich geändert. Wähle ihn erneut aus." });
        }
        if (getBotPlayerIds().includes(visit.playerId)) {
          return reply.code(400).send({ error: "Bot-Würfe können hier nicht korrigiert werden." });
        }
        const offset = before.history.slice(0, body.visitIndex).reduce((total, item) => total + item.darts.length, 0);
        const state = correctDart(offset + body.dartIndex, body.dart, body.visitIndex < before.history.length);
        reconcileCorrectedVisit(before, state);
        return dashboardState(state);
      } catch (error) {
        return reply.code(400).send({
          error: (error as Error).message,
        });
      }
    }
  );

  app.get("/api/game/statistics", async () => {
    return getGameStatistics();
  });

  app.get("/api/game/checkouts", async () => {
    return getCheckoutRecommendations();
  });
}
