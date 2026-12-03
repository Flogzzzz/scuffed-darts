import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { dartScore, isValidDart, type X01Config } from "@scuffed-darts/game-engine";
import type { BoardThrow, BoardUpdate } from "../src/adapters/autodarts-poller";
import { gameRoutes } from "../src/routes/game-routes";
import { autodartsRoutes } from "../src/routes/autodarts-routes";
import { boardResetStatus, processBoardUpdate } from "../src/services/game-integration";
import { getGameState, playBotStep, startGame } from "../src/services/game-service";
import { chooseBotDart, type BotDefinition } from "../src/services/bot-player";
import { PlayerStore } from "../src/services/player-store";

function config(startScore = 501): X01Config {
  return {
    startScore,
    inMode: "single",
    outMode: "double",
    players: ["Alex", "Sam"],
    legsToWinSet: 2,
    setsToWinMatch: 1,
  };
}

const empty: BoardUpdate = {
  connected: true, status: "throw", event: "manualReset", throws: [], total: 0,
};
const takeoutFinished: BoardUpdate = { ...empty, event: "takeoutFinished" };
const single: BoardThrow = { segment: "S20", segmentNumber: 20, multiplier: 1, score: 20 };
const double: BoardThrow = { segment: "D20", segmentNumber: 20, multiplier: 2, score: 40 };
const triple: BoardThrow = { segment: "T20", segmentNumber: 20, multiplier: 3, score: 60 };

function boardThrows(...throws: BoardThrow[]) {
  processBoardUpdate({
    ...empty,
    status: throws.length === 3 ? "takeout" : "throw",
    event: "throwDetected",
    throws,
    total: throws.reduce((total, dart) => total + dart.score, 0),
  });
}

test("a replacement match waits for a reset and counts identical darts by position", () => {
  startGame(config());
  processBoardUpdate(empty);
  boardThrows(single);

  startGame(config());
  boardThrows(single, triple);
  assert.equal(getGameState()?.players[0].remaining, 501);
  processBoardUpdate(empty);
  assert.equal(getGameState()?.history.length, 0);

  boardThrows(single, single);
  boardThrows(single, single);
  assert.equal(getGameState()?.players[0].remaining, 461);
  assert.equal(getGameState()?.currentVisit.darts.length, 2);
});

test("disconnect preserves the visit until a confirmed reset", () => {
  startGame(config());
  processBoardUpdate(empty);
  boardThrows(single);
  processBoardUpdate({ ...empty, connected: false });
  assert.equal(getGameState()?.activePlayerIndex, 0);
  assert.equal(getGameState()?.history.length, 0);

  boardThrows(single, triple);
  assert.equal(getGameState()?.players[0].remaining, 481);
  processBoardUpdate(empty);
  processBoardUpdate(empty);
  assert.equal(getGameState()?.activePlayerIndex, 1);
  assert.equal(getGameState()?.history.length, 1);
  boardThrows(triple);
  assert.equal(getGameState()?.players[1].remaining, 441);
});

for (const [result, firstDart] of [["bust", triple], ["checkout", double]] as const) {
  test(`extra darts after an early ${result} stay out of the next visit`, () => {
    startGame(config(40));
    processBoardUpdate(empty);
    boardThrows(firstDart);
    boardThrows(firstDart, single, triple);
    assert.equal(getGameState()?.currentVisit[result], true);
    assert.equal(getGameState()?.currentVisit.darts.length, 1);
    assert.equal(getGameState()?.players[1].remaining, 40);

    processBoardUpdate(empty);
    assert.equal(getGameState()?.activePlayerIndex, 1);
    assert.equal(getGameState()?.history.length, 1);
    assert.equal(getGameState()?.currentVisit.darts.length, 0);
    boardThrows(single);
    assert.equal(getGameState()?.players[1].remaining, 20);
  });
}

test("the dashboard can request checkouts with the matching game state", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes);

  startGame(config(40));
  const legacy = await app.inject("/api/game/state");
  assert.equal(legacy.statusCode, 200);
  assert.equal(Object.hasOwn(legacy.json(), "checkouts"), false);

  const before = await app.inject("/api/game/state?includeCheckouts=true");
  assert.equal(before.statusCode, 200);
  assert.deepEqual(before.json().checkouts[0], [{ segment: 20, multiplier: 2 }]);
  const checkout = await app.inject({
    method: "POST",
    url: "/api/game/throw",
    payload: { segment: 20, multiplier: 2 },
  });
  assert.equal(checkout.statusCode, 200);
  const after = await app.inject("/api/game/state?includeCheckouts=true");
  assert.equal(after.json().currentVisit.completed, true);
  assert.deepEqual(after.json().checkouts, []);
});

test("missing a checkout suggestion does not prevent the next legal dart from scoring", () => {
  startGame(config(40));
  processBoardUpdate(empty);
  boardThrows(single);
  assert.equal(getGameState()?.currentVisit.completed, false);
  boardThrows(single, { segment: "D10", segmentNumber: 10, multiplier: 2, score: 20 });
  assert.equal(getGameState()?.currentVisit.checkout, true);
  assert.equal(getGameState()?.currentVisit.darts.length, 2);
});

test("the Autodarts reset waits for an empty board and preserves a partial visit", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(autodartsRoutes);
  let upstreamStatus = 204;
  const resetUpstream: typeof fetch = async (url, options) => {
    assert.equal(url, "http://127.0.0.1:3180/api/reset");
    assert.equal(options?.method, "POST");
    return new Response(null, { status: upstreamStatus });
  };
  const upstream = t.mock.method(globalThis, "fetch", resetUpstream);
  const reset = () => app.inject({ method: "POST", url: "/api/autodarts/reset" });

  startGame(config());
  processBoardUpdate(empty);
  boardThrows(single);
  assert.equal((await reset()).statusCode, 204);
  assert.equal(boardResetStatus(), "waiting");
  boardThrows(single, triple);
  assert.equal(getGameState()?.players[0].remaining, 481);
  processBoardUpdate(empty);
  assert.equal(boardResetStatus(), null);
  assert.equal(getGameState()?.history.length, 0);

  boardThrows(triple, single);
  assert.equal(getGameState()?.currentVisit.darts.length, 3);
  assert.equal(getGameState()?.players[0].remaining, 401);
  assert.equal((await reset()).statusCode, 204);
  processBoardUpdate(empty);
  processBoardUpdate(empty);
  assert.equal(getGameState()?.history.length, 1);
  assert.equal(getGameState()?.activePlayerIndex, 1);

  upstreamStatus = 503;
  assert.equal((await reset()).statusCode, 503);
  assert.equal(upstream.mock.callCount(), 3);
  boardThrows(single);
  assert.equal(getGameState()?.players[1].remaining, 481);
});

test("a malformed board hit is recorded as a miss without blocking the next dart", () => {
  startGame(config(40));
  processBoardUpdate(empty);
  boardThrows({ segment: "unknown", segmentNumber: 0, multiplier: 1, score: 0 }, double);
  assert.deepEqual(getGameState()?.currentVisit.darts, [
    { segment: 0, multiplier: 0 }, { segment: 20, multiplier: 2 },
  ]);
  assert.equal(getGameState()?.currentVisit.checkout, true);
});

test("correcting a board dart can cause and reopen a bust without losing physical throws", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes);
  const start = await app.inject({
    method: "POST",
    url: "/api/game/start",
    payload: { ...config(40), botPlayerIds: [null, null] },
  });
  const { matchId } = start.json();
  processBoardUpdate(empty);
  const s1 = { segment: "S1", segmentNumber: 1, multiplier: 1, score: 1 };
  boardThrows(single, s1);
  assert.equal(getGameState()?.players[0].remaining, 19);

  const correct = (expectedMultiplier: number, multiplier: number, id = matchId) => app.inject({
    method: "POST",
    url: "/api/game/correct",
    payload: {
      matchId: id, visitIndex: 0, dartIndex: 0,
      expectedDart: { segment: 20, multiplier: expectedMultiplier },
      dart: { segment: 20, multiplier },
    },
  });
  const bust = await correct(1, 3);
  assert.equal(bust.statusCode, 200);
  assert.equal(bust.json().currentVisit.bust, true);
  assert.equal(bust.json().currentVisit.darts.length, 1);
  boardThrows(single, s1);
  assert.equal(getGameState()?.currentVisit.darts.length, 1);
  assert.equal((await correct(1, 3)).statusCode, 409);

  assert.equal((await correct(3, 1)).statusCode, 200);
  boardThrows(single, s1);
  boardThrows(single, s1);
  assert.equal(getGameState()?.currentVisit.darts.length, 2);
  assert.equal(getGameState()?.players[0].remaining, 19);

  processBoardUpdate(empty);
  assert.equal((await correct(1, 3)).statusCode, 400);
  startGame(config());
  assert.equal((await correct(1, 3)).statusCode, 409);
});

const bots = new Map<string, BotDefinition>(
  [20, 30, 40, 50, 60, 80].map((averageMin, index) => {
    const id = `level-${index + 1}`;
    return [id, { id, name: `Testbot ${index + 1}`, averageMin, averageMax: averageMin + 10 }];
  })
);

test("bot scoring averages are within their configured bands", () => {
  let seed = 42;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const state = startGame(config());
  for (const bot of bots.values()) {
    let total = 0;
    for (let i = 0; i < 3000; i++) {
      const dart = chooseBotDart(state, bot, [], random);
      assert.ok(isValidDart(dart));
      total += dartScore(dart);
    }
    const average = total / 1000;
    assert.ok(average >= bot.averageMin && average <= bot.averageMax, `${bot.name}: ${average}`);
  }
});

test("bot and physical visits stay separate and a replacement match stops the bot", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes, { bots });
  assert.equal((await app.inject("/api/bots")).json().length, 6);
  const match = await app.inject({
    method: "POST",
    url: "/api/game/start",
    payload: { ...config(), botPlayerIds: [null, "level-1"] },
  });
  assert.equal(match.statusCode, 200);
  assert.deepEqual(match.json().botPlayerIds, [1]);
  assert.equal(match.json().players[1].name, bots.get("level-1")?.name);

  processBoardUpdate(takeoutFinished);
  boardThrows(single);
  assert.equal(getGameState()?.players[0].remaining, 481);
  processBoardUpdate({ ...takeoutFinished, status: "takeoutInProgress" });
  assert.equal(getGameState()?.activePlayerIndex, 0);
  processBoardUpdate(takeoutFinished);
  assert.equal(getGameState()?.activePlayerIndex, 1);
  boardThrows(triple);
  assert.equal(getGameState()?.currentVisit.darts.length, 0);
  const manual = await app.inject({ method: "POST", url: "/api/game/throw", payload: { segment: 20, multiplier: 3 } });
  assert.equal(manual.statusCode, 409);
  for (let step = 0; step < 4; step++) playBotStep();
  assert.equal(getGameState()?.history[1].darts.length, 3);
  assert.equal(getGameState()?.activePlayerIndex, 0);

  boardThrows(triple);
  assert.equal(getGameState()?.players[0].remaining, 481);
  processBoardUpdate(takeoutFinished);
  boardThrows(single);
  assert.equal(getGameState()?.players[0].remaining, 461);

  const botFirst = await app.inject({
    method: "POST",
    url: "/api/game/start",
    payload: { ...config(), botPlayerIds: ["level-1", null] },
  });
  assert.equal(botFirst.statusCode, 200);
  playBotStep();
  assert.equal(getGameState()?.currentVisit.darts.length, 1);
  startGame(config());
  playBotStep();
  assert.equal(getGameState()?.currentVisit.darts.length, 0);
});

test("a bot can open and win a match without a connected board", (t) => {
  const bot = bots.get("level-1");
  assert.ok(bot);
  let seed = 123;
  t.mock.method(Math, "random", () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  });

  startGame({ ...config(301), players: [bot.name], inMode: "double", legsToWinSet: 1 }, undefined, [bot]);
  processBoardUpdate({ ...empty, connected: false });
  for (let step = 0; step < 500 && !getGameState()?.finished; step++) playBotStep();

  const state = getGameState();
  assert.equal(state?.finished, true);
  assert.equal(state?.history.find((visit) => visit.total > 0)?.darts.find((dart) => dart.multiplier > 0)?.multiplier, 2);
  assert.equal(state?.history.at(-1)?.darts.at(-1)?.multiplier, 2);
});

test("121 training advances on checkout and restores its full checkpoint on a failed visit", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes);
  const endpoint = "/api/training/121/start";
  const start = (payload: object) => app.inject({ method: "POST", url: endpoint, payload });
  const read = async () => (await app.inject("/api/game/state?includeCheckouts=true")).json();
  const current = startGame(config());
  const { matchId } = await read();
  assert.equal((await start({ visits: 0, checkpointMode: "full" })).statusCode, 400);
  assert.equal((await start({ visits: 6, checkpointMode: "full" })).statusCode, 400);
  assert.equal((await start({ visits: 1, checkpointMode: "full" })).statusCode, 409);
  assert.equal(getGameState()?.config.startScore, current.config.startScore);
  assert.equal((await start({ visits: 1, checkpointMode: "full", replaceMatchId: matchId })).statusCode, 200);

  boardThrows(triple, triple);
  assert.equal(getGameState()?.players[0].remaining, 121);
  processBoardUpdate(empty);
  boardThrows(triple, { segment: "T15", segmentNumber: 15, multiplier: 3, score: 45 }, { segment: "D8", segmentNumber: 8, multiplier: 2, score: 16 });
  processBoardUpdate(takeoutFinished);
  processBoardUpdate(takeoutFinished);
  assert.deepEqual((await read()).training, {
    visits: 1, checkpointMode: "full", target: 122, checkpoint: 122, visitsLeft: 1, notice: "checkpoint",
  });
  boardThrows(triple, triple, single);
  processBoardUpdate(takeoutFinished);
  assert.equal((await read()).training.notice, "failed");
  assert.equal(getGameState()?.players[0].remaining, 122);
  assert.equal((await app.inject({ method: "POST", url: "/api/training/121/stop" })).statusCode, 200);
  assert.equal(getGameState(), null);
});

test("light checkpoints save early finishes and reset to 121 on a last-visit finish", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes);
  const read = async () => (await app.inject("/api/game/state?includeCheckouts=true")).json();
  const start = await app.inject({
    method: "POST",
    url: "/api/training/121/start",
    payload: { visits: 2, checkpointMode: "light" },
  });
  assert.equal(start.statusCode, 200);
  processBoardUpdate(empty);
  boardThrows(triple, { segment: "T15", segmentNumber: 15, multiplier: 3, score: 45 }, { segment: "D8", segmentNumber: 8, multiplier: 2, score: 16 });
  processBoardUpdate(takeoutFinished);
  assert.equal((await read()).training.checkpoint, 122);

  const miss = { segment: "MISS", segmentNumber: 0, multiplier: 0, score: 0 };
  boardThrows(single, miss, miss);
  processBoardUpdate(takeoutFinished);
  assert.equal((await read()).training.visitsLeft, 1);
  assert.equal(getGameState()?.players[0].remaining, 102);
  boardThrows(triple, { segment: "S2", segmentNumber: 2, multiplier: 1, score: 2 }, double);
  processBoardUpdate(takeoutFinished);
  assert.deepEqual((await read()).training, {
    visits: 2, checkpointMode: "light", target: 121, checkpoint: null, visitsLeft: 2, notice: "lightReset",
  });
});

test("Around the Cock counts every dart and stores Single and Multi results outside X01", async (t) => {
  const store = new PlayerStore(":memory:");
  const app = Fastify();
  t.after(async () => {
    await app.close();
    store.close();
  });
  await app.register(gameRoutes, { playerStore: store });
  const profile = store.create("Alex");
  assert.ok(profile);
  const post = (url: string, payload?: object) => app.inject({ method: "POST", url, payload });
  const read = async () => (await app.inject("/api/game/state?includeCheckouts=true")).json().around;
  const start = (mode: string) => post("/api/training/around/start", { mode, playerId: profile.id });
  const scoringDart = (segment: number, multiplier: number) => ({
    segment: `${["", "S", "D", "T"][multiplier]}${segment}`,
    segmentNumber: segment, multiplier, score: segment * multiplier,
  });

  assert.equal((await start("single")).statusCode, 200);
  processBoardUpdate(empty);
  boardThrows(scoringDart(1, 3), scoringDart(3, 1), scoringDart(2, 2));
  assert.equal((await read()).target, 3);
  assert.equal((await read()).dartsThrown, 3);
  processBoardUpdate(takeoutFinished);
  for (let target = 3; target <= 20; target += 3) {
    const visit = [target, target + 1, target + 2].map((segment) => scoringDart(segment, 1));
    boardThrows(...visit);
    processBoardUpdate(takeoutFinished);
  }
  assert.equal((await read()).finished, true);
  assert.equal((await read()).dartsThrown, 21);

  assert.equal((await start("multi")).statusCode, 200);
  processBoardUpdate(empty);
  const opener = scoringDart(1, 3);
  boardThrows(opener);
  assert.equal((await read()).target, 4);
  boardThrows(opener, scoringDart(4, 2), scoringDart(6, 3));
  assert.equal((await read()).target, 9);
  processBoardUpdate(takeoutFinished);
  boardThrows(...[9, 12, 15].map((segment) => scoringDart(segment, 3)));
  processBoardUpdate(takeoutFinished);
  boardThrows(scoringDart(18, 3), scoringDart(20, 1));
  processBoardUpdate(takeoutFinished);
  processBoardUpdate(takeoutFinished);
  assert.equal((await read()).finished, true);
  assert.equal((await read()).dartsThrown, 7);

  const stats = (await app.inject(`/api/players/${profile.id}/training-statistics`)).json();
  assert.deepEqual(stats.results.map(({ variant, sessions, fewestDarts }: { variant: string; sessions: number; fewestDarts: number }) => (
    [variant, sessions, fewestDarts]
  )), [["around-multi", 1, 7], ["around-single", 1, 21]]);
  assert.equal(store.details(profile.id)?.matches, 0);
  await post("/api/training/around/stop");
});

test("121 saves confirmed visits to the selected player in one training session", async (t) => {
  const store = new PlayerStore(":memory:");
  const app = Fastify();
  t.after(async () => {
    await app.close();
    store.close();
  });
  await app.register(gameRoutes, { playerStore: store });
  const profile = store.create("Alex");
  assert.ok(profile);
  const response = await app.inject({
    method: "POST", url: "/api/training/121/start",
    payload: { visits: 3, checkpointMode: "full", playerId: profile.id },
  });
  assert.equal(response.statusCode, 200);
  processBoardUpdate(empty);
  boardThrows(triple, { segment: "T15", segmentNumber: 15, multiplier: 3, score: 45 }, { segment: "D8", segmentNumber: 8, multiplier: 2, score: 16 });
  processBoardUpdate(takeoutFinished);
  boardThrows(single, single, single);
  processBoardUpdate(takeoutFinished);
  const { results } = store.trainingDetails(profile.id)!;
  assert.deepEqual(JSON.parse(JSON.stringify(results)), [{
    variant: "121", sessions: 1, totalDarts: 6, fewestDarts: 6, averageDarts: 6, bestCheckout: 121,
  }]);
  assert.equal(store.details(profile.id)?.matches, 0);
  await app.inject({ method: "POST", url: "/api/training/121/stop" });
});
