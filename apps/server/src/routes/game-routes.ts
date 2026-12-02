import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { PlayerStore } from "../services/player-store";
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
} from "../services/game-service";

const profileName = z.object({ name: z.string().trim().min(1).max(60) });
const profileIds = z.array(z.uuid().nullable()).min(1).max(4);

export async function gameRoutes(app: FastifyInstance, options: { playerStore?: PlayerStore } = {}) {
  const store = options.playerStore;

  if (store) {
    app.get("/api/players", async () => store.list());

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

  app.post<{ Body: X01Config & { localPlayerIds?: unknown } }>(
    "/api/game/start",
    async (request, reply) => {
      try {
        const { localPlayerIds, ...config } = request.body;
        if (localPlayerIds === undefined) return startGame(config);

        const ids = profileIds.parse(localPlayerIds);
        if (ids.length !== config.players?.length) {
          return reply.code(400).send({ error: "Die Spielerauswahl passt nicht zur Anzahl Spieler." });
        }

        const selected = ids.filter((id) => id !== null);
        if (!selected.length) return startGame(config);
        if (!store || new Set(selected).size !== selected.length) {
          return reply.code(400).send({ error: "Wähle für jeden Platz ein eigenes lokales Profil." });
        }

        const players = ids.map((id, index) => {
          if (id === null) return config.players[index];
          const name = store.nameFor(id);
          if (!name) throw new Error("Das gewählte Spielerprofil wurde nicht gefunden.");
          return name;
        });
        return startGame({ ...config, players }, { store, ids });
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
      if (state && request.query.includeCheckouts === "true") {
        return { ...state, checkouts: getCheckoutRecommendations() };
      }
      return state;
    }
  );

  app.post<{ Body: Dart }>(
    "/api/game/throw",
    async (request, reply) => {
      try {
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

  app.post<{ Body: { index: number; dart: Dart } }>(
    "/api/game/correct",
    async (request, reply) => {
      try {
        correctDart(request.body.index, request.body.dart);
        return getGameState();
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
