import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { PlayerStore } from "../services/player-store";
import { withLegForm, type BotDefinition } from "../services/bot-player";
import { checkoutRanges, type CheckoutRange } from "../services/random-checkout";
import { hasManualDart, hasManualBoardDart, noteManualDart, noteManualBoardDart, reconcileCorrectedVisit } from "../services/game-integration";
import type {
  X01Config,
  Dart,
} from "@scuffed-darts/game-engine";

import {
  startGame,
  stopGame,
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
  getRandomCheckout,
  isCheckoutTraining,
  startTraining,
  startRandomCheckout,
  finishRandomCheckout,
  stopTraining,
  startAround,
  getAround,
  startCricket,
  stopCricket,
  getCricket,
  getBoardVisit,
  getBullOff,
  confirmBullThrow,
  endBoardVisit,
  editAlternateDart,
  getAlternateGame,
  isBotTurn,
} from "../services/game-service";

const profileName = z.object({ name: z.string().trim().min(1).max(60) });
const profileIds = z.array(z.uuid().nullable()).min(1).max(4);
const botIds = z.array(z.string().nullable()).min(1).max(4);
const checkoutTrainingConfig = z.object({
  visits: z.number().int().min(1).max(5),
  replaceMatchId: z.uuid().optional(),
  playerId: z.uuid().optional(),
});
const trainingConfig = checkoutTrainingConfig.extend({
  checkpointMode: z.enum(["none", "full", "light"]),
});
const randomConfig = checkoutTrainingConfig.extend({
  ranges: z.array(z.custom<CheckoutRange>(
    (range) => typeof range === "string" && Object.hasOwn(checkoutRanges, range)
  )).min(1).max(Object.keys(checkoutRanges).length),
});
const aroundConfig = z.object({
  mode: z.enum(["single", "multi"]),
  bull: z.boolean().default(false),
  replaceMatchId: z.uuid().optional(),
  playerId: z.uuid().optional(),
});
const correctionDart = z.object({
  segment: z.number().int(),
  multiplier: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  position: z.object({ x: z.number(), y: z.number() })
    .refine(({ x, y }) => Math.hypot(x, y) <= 1.18).optional(),
});
const correction = z.union([
  z.object({ index: z.number().int().nonnegative(), dart: correctionDart }),
  z.object({
    matchId: z.uuid(),
    visitIndex: z.number().int().nonnegative(),
    dartIndex: z.number().int().nonnegative(),
    expectedDart: correctionDart.nullable(),
    dart: correctionDart,
  }),
]);

function dashboardState(state: NonNullable<ReturnType<typeof getGameState>>) {
  return {
    ...state,
    matchId: getMatchId(),
    training: getTraining(state),
    randomCheckout: getRandomCheckout(state),
    checkouts: isBotTurn(state) ? [] : getCheckoutRecommendations(),
    botPlayerIds: getBotPlayerIds(),
    bullOff: getBullOff(),
    manualDartInVisit: hasManualDart(state),
  };
}

function requiresMatchConfirmation(replaceMatchId?: string) {
  if (getCricket()?.finished === false) return replaceMatchId !== getMatchId();
  const current = getGameState();
  return current && !current.finished && !isCheckoutTraining() && replaceMatchId !== getMatchId();
}

function alternateDashboard() {
  const game = getAlternateGame();
  const visit = getBoardVisit();
  return game && visit && { ...game, manualDartInVisit: hasManualBoardDart(visit.visitIndex, visit.darts.length) };
}

export async function gameRoutes(
  app: FastifyInstance,
  options: { playerStore?: PlayerStore; bots?: ReadonlyMap<string, BotDefinition>; onGameStarted?: () => void } = {}
) {
  const store = options.playerStore;
  function gameStarted<T>(state: T) {
    options.onGameStarted?.();
    return state;
  }
  function profileFor(id?: string) {
    if (!id || !store) return undefined;
    const name = store.nameFor(id);
    if (name) return { store, id, name };
  }

  app.get("/api/bots", async () => [...(options.bots?.values() ?? [])]);
  app.post("/api/cricket/start", async (request, reply) => {
    const name = z.string().trim().min(1).max(60);
    const parsed = z.object({ names: z.tuple([name, name]), replaceMatchId: z.uuid().optional() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Gib zwei gültige Spielernamen ein." });
    if (getBoardVisit()?.finished === false && parsed.data.replaceMatchId !== getMatchId()) {
      return reply.code(409).send({ error: "Es läuft bereits ein Spiel oder Training." });
    }
    return gameStarted(startCricket(parsed.data.names));
  });

  app.post("/api/cricket/stop", async (request, reply) => {
    const parsed = z.object({ matchId: z.uuid() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Die Match-ID fehlt oder ist ungültig." });
    if (!stopCricket(parsed.data.matchId)) return reply.code(409).send({ error: "Dieses Cricket-Match ist nicht mehr aktiv." });
    return reply.code(204).send();
  });
  app.post("/api/training/121/start", async (request, reply) => {
    const parsed = trainingConfig.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Wähle 1 bis 5 Aufnahmen und einen gültigen Checkpoint-Modus." });
    }
    const { replaceMatchId, playerId, ...config } = parsed.data;
    if (requiresMatchConfirmation(replaceMatchId)) {
      return reply.code(409).send({ error: "Ein Match läuft bereits." });
    }
    const profile = profileFor(playerId);
    if (playerId && !profile) return reply.code(404).send({ error: "Spielerprofil wurde nicht gefunden." });
    return gameStarted(dashboardState(startTraining(config, profile)));
  });
  app.post("/api/training/121/stop", async () => {
    stopTraining("121");
    return null;
  });

  app.post("/api/training/random-checkout/start", async (request, reply) => {
    const parsed = randomConfig.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Wähle 1 bis 5 Aufnahmen und mindestens einen gültigen Schwierigkeitsbereich." });
    }
    const { replaceMatchId, playerId, ...config } = parsed.data;
    if (requiresMatchConfirmation(replaceMatchId)) {
      return reply.code(409).send({ error: "Ein Match läuft bereits." });
    }
    const profile = profileFor(playerId);
    if (playerId && !profile) return reply.code(404).send({ error: "Spielerprofil wurde nicht gefunden." });
    return gameStarted(dashboardState(startRandomCheckout(config, profile)));
  });

  app.post("/api/training/random-checkout/stop", async () => finishRandomCheckout());

  app.post("/api/training/around/start", async (request, reply) => {
    const parsed = aroundConfig.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Wähle Single oder Multi." });
    if (requiresMatchConfirmation(parsed.data.replaceMatchId)) {
      return reply.code(409).send({ error: "Ein Match läuft bereits." });
    }
    const profile = profileFor(parsed.data.playerId);
    if (parsed.data.playerId && !profile) return reply.code(404).send({ error: "Spielerprofil wurde nicht gefunden." });
    const state = startAround(parsed.data.mode, profile?.name ?? "Gast", parsed.data.bull, profile);
    return gameStarted({ ...state, matchId: getMatchId() });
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

  app.post<{ Body: X01Config & { localPlayerIds?: unknown; botPlayerIds?: unknown; botDisplayNames?: unknown; botAverageRanges?: unknown; replaceMatchId?: string; bullOff?: boolean } }>(
    "/api/game/start",
    async (request, reply) => {
      try {
        const { localPlayerIds, botPlayerIds, botDisplayNames, botAverageRanges, replaceMatchId, bullOff, ...config } = request.body;
        if (bullOff !== undefined && typeof bullOff !== "boolean") return reply.code(400).send({ error: "Ungültige Einstellung für Ausbullen." });
        if (getCricket()?.finished === false && replaceMatchId !== getMatchId()) {
          return reply.code(409).send({ error: "Ein Cricket-Match läuft bereits." });
        }
        const customBots = botDisplayNames !== undefined || botAverageRanges !== undefined;
        if (customBots && getBoardVisit()?.finished === false) {
          return reply.code(409).send({ error: "Beende zuerst das laufende Spiel." });
        }
        if (customBots && botPlayerIds === undefined) throw new Error("Benutzerdefinierte Bots brauchen eine Bot-Auswahl.");
        if (localPlayerIds === undefined && botPlayerIds === undefined) {
          const state = startGame(config, undefined, [], bullOff);
          return gameStarted(bullOff ? dashboardState(state) : state);
        }
        const count = config.players?.length;
        if (!Array.isArray(config.players) || count < 1 || count > 4) {
          return reply.code(400).send({ error: "Wähle ein bis vier Spieler." });
        }
        const ids = localPlayerIds === undefined ? Array<null>(count).fill(null) : profileIds.parse(localPlayerIds);
        const selectedBots = botPlayerIds === undefined ? Array<null>(count).fill(null) : botIds.parse(botPlayerIds);
        const displayNames = botDisplayNames === undefined ? Array<null>(count).fill(null)
          : z.array(profileName.shape.name.nullable()).length(count).parse(botDisplayNames);
        const average = z.number().int().min(1).max(180);
        const range = z.object({ min: average, max: average }).refine(({ min, max }) => min <= max);
        const ranges = botAverageRanges === undefined ? Array<null>(count).fill(null)
          : z.array(range.nullable()).length(count).parse(botAverageRanges);
        if (ids.length !== count || selectedBots.length !== count) {
          return reply.code(400).send({ error: "Die Spielerauswahl passt nicht zur Anzahl Spieler." });
        }
        if (selectedBots.some((bot, index) => !bot && (displayNames[index] !== null || ranges[index] !== null))) {
          throw new Error("Ein Name oder Average kann nur einem Bot zugeordnet werden.");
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
          const override = ranges[index];
          return override ? withLegForm({ ...bot, averageMin: override.min, averageMax: override.max }) : bot;
        });
        const players = ids.map((id, index) => {
          const bot = bots[index];
          if (bot) return displayNames[index] ?? bot.name;
          if (id === null) return config.players[index];
          const name = store?.nameFor(id);
          if (!name) throw new Error("Das gewählte Spielerprofil wurde nicht gefunden.");
          return name;
        });
        const state = startGame({ ...config, players }, store && selected.length ? { store, ids } : undefined, bots, bullOff);
        return gameStarted(bullOff ? dashboardState(state) : botPlayerIds === undefined ? state : { ...state, matchId: getMatchId(), botPlayerIds: getBotPlayerIds() });
      } catch (error) {
        return reply.code(400).send({
          error: (error as Error).message,
        });
      }
    }
  );

  app.post("/api/game/bull/confirm", async (request, reply) => {
    const body = z.object({ matchId: z.uuid(), visitIndex: z.number().int().nonnegative(),
      distance: z.number().min(0).max(250).nullable().optional(),
      position: z.object({ x: z.number(), y: z.number() })
        .refine(({ x, y }) => Math.hypot(x, y) <= 1.17).optional(),
    }).refine(({ distance, position }) => distance === undefined || position === undefined).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Wähle einen Treffer auf der Scheibe, eine Distanz zwischen 0 und 250 mm oder Miss." });
    const { matchId, visitIndex, distance, position } = body.data;
    if (!confirmBullThrow(matchId, visitIndex, distance, position)) {
      return reply.code(409).send({ error: "Der Wurf ist nicht mehr aktuell oder die Distanz fehlt." });
    }
    return dashboardState(getGameState()!);
  });

  app.get<{ Querystring: { includeCheckouts?: string } }>(
    "/api/game/state",
    async (request) => {
      const state = getGameState();
      if (request.query.includeCheckouts === "true") {
        const alternate = alternateDashboard();
        if (alternate) return alternate;
        if (state) return dashboardState(state);
      }
      return state;
    }
  );

  app.post("/api/game/stop", async (request, reply) => {
    const body = z.object({ matchId: z.uuid() }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Die Match-ID fehlt oder ist ungültig." });
    if (!stopGame(body.data.matchId)) {
      return reply.code(409).send({ error: "Dieses X01-Match läuft nicht mehr." });
    }
    return reply.code(204).send();
  });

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

  app.post<{ Body?: { matchId: string; visitIndex: number } }>("/api/game/end-visit", async (request, reply) => {
    try {
        if (getAlternateGame()) {
          const visit = getBoardVisit();
          if (!visit || !request.body || request.body.matchId !== getMatchId() ||
            request.body.visitIndex !== visit.visitIndex || visit.finished || !visit.completed ||
            !hasManualBoardDart(visit.visitIndex, visit.darts.length)) {
            return reply.code(409).send({ error: "Die Aufnahme ist nicht mehr aktuell." });
          }
          endBoardVisit();
          return alternateDashboard();
        }
        const state = getGameState();
        if (state && isBotTurn(state)) return reply.code(409).send({ error: "Ein Bot ist am Zug." });
      if (request.body) {
        if (!state || state.finished || !state.currentVisit.completed || !hasManualDart(state) ||
          request.body.matchId !== getMatchId() || request.body.visitIndex !== state.history.length) {
          return reply.code(409).send({ error: "Die Aufnahme ist nicht mehr aktuell." });
        }
        return dashboardState(endVisit());
      }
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
        if (getAlternateGame()) {
          if ("index" in body || !editAlternateDart(body)) {
            return reply.code(409).send({ error: "Die Aufnahme hat sich geändert. Wähle den Dart erneut aus." });
          }
          if (body.expectedDart === null) noteManualBoardDart(body.visitIndex);
          return alternateDashboard();
        }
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
        if (body.expectedDart === null) {
          if (
            body.matchId !== getMatchId() || before.finished || isBotTurn(before) ||
            body.visitIndex !== before.history.length || before.currentVisit.completed ||
            body.dartIndex !== before.currentVisit.darts.length
          ) {
            return reply.code(409).send({ error: "Das Dart-Feld ist nicht mehr frei. Wähle den Treffer erneut aus." });
          }
          const state = throwDart(body.dart);
          noteManualDart(state);
          return dashboardState(state);
        }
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
