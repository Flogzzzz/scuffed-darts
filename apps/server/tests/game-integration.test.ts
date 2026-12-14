import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { dartScore, getCheckouts, isValidDart, type X01Config } from "@scuffed-darts/game-engine";
import { boardPosition, type BoardThrow, type BoardUpdate } from "../src/adapters/autodarts-poller";
import { gameRoutes } from "../src/routes/game-routes";
import { autodartsRoutes } from "../src/routes/autodarts-routes";
import { boardControlStatus, processBoardUpdate, requestBoardControl } from "../src/services/game-integration";
import { getGameState, playBotStep, startGame } from "../src/services/game-service";
import { chooseBotBullPosition, chooseBotDart, withLegForm, type BotDefinition } from "../src/services/bot-player";
import { PlayerStore } from "../src/services/player-store";
import { checkoutTargets } from "../src/services/random-checkout";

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

test("bull-off compares measured throws, resolves a tie and starts X01 with the winner", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes);
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  const read = async () => (await app.inject("/api/game/state?includeCheckouts=true")).json();
  const started = await post("/api/game/start", { ...config(40), bullOff: true });
  assert.equal(started.statusCode, 200);
  const { matchId } = started.json();
  assert.equal((await post("/api/game/throw", { segment: 20, multiplier: 2 })).statusCode, 400);
  processBoardUpdate(empty);
  const attempt = (x: number) => {
    boardThrows({ ...single, position: { x, y: 0 } }, triple);
    processBoardUpdate(takeoutFinished);
  };
  attempt(0.1);
  assert.equal((await read()).bullOff.attempts[0].distance, 17);
  attempt(0.104);
  assert.equal((await read()).bullOff.round, 2);
  attempt(0.08);
  attempt(0.03);
  const match = await read();
  assert.equal(match.matchId, matchId);
  assert.equal(match.bullOff.winnerIndex, 1);
  assert.equal(match.activePlayerIndex, 1);
  assert.equal(match.currentVisit.playerId, 1);
  assert.deepEqual(match.history, []);
  assert.equal(match.players[1].statistics.dartsThrown, 0);
  processBoardUpdate(takeoutFinished);
  boardThrows(double);
  processBoardUpdate(takeoutFinished);
  assert.equal((await read()).activePlayerIndex, 0);
});

test("bots simulate bull throws more tightly at higher averages and use the winning position", async (t) => {
  const low = { id: "low", name: "Low", averageMin: 20, averageMax: 30 };
  const high = { id: "high", name: "High", averageMin: 80, averageMax: 90 };
  const radius = (bot: BotDefinition) => {
    const point = chooseBotBullPosition(bot, () => 0.5);
    return Math.hypot(point.x, point.y);
  };
  assert.ok(radius(high) < radius(low));
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes, { bots: new Map([[high.id, high]]) });
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  const started = await post("/api/game/start", { ...config(), bullOff: true, botPlayerIds: [null, high.id] });
  assert.equal(started.statusCode, 200);
  const { matchId } = started.json();
  assert.equal((await post("/api/game/bull/confirm", { matchId, visitIndex: 0, distance: 250 })).statusCode, 200);
  assert.equal((await post("/api/game/bull/confirm", { matchId, visitIndex: 0, distance: 1 })).statusCode, 409);
  playBotStep();
  const match = (await app.inject("/api/game/state?includeCheckouts=true")).json();
  assert.equal(match.bullOff.winnerIndex, 1);
  assert.equal(match.activePlayerIndex, 1);
  assert.ok(match.bullOff.attempts[1].distance < 250);
  assert.equal(match.currentVisit.darts.length, 0);
});

test("bull-off accepts a selected position for both an unrecognised and a corrected first dart", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes);
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  const start = await post("/api/game/start", { ...config(), bullOff: true });
  const { matchId } = start.json();
  const confirm = (visitIndex: number, position: { x: number; y: number }) =>
    post("/api/game/bull/confirm", { matchId, visitIndex, position });
  assert.equal((await confirm(0, { x: 2, y: 0 })).statusCode, 400);
  assert.equal((await confirm(0, { x: 0.1, y: 0 })).json().bullOff.attempts[0].distance, 17);
  processBoardUpdate(empty);
  boardThrows({ ...single, position: { x: 0.3, y: 0 } });
  const result = await confirm(1, { x: 0, y: -0.05 });
  assert.equal(result.statusCode, 200);
  assert.equal(result.json().bullOff.attempts[1].distance, 8.5);
  assert.equal(result.json().activePlayerIndex, 1);
  assert.deepEqual(result.json().currentVisit.darts, []);
});

test("board coordinates follow the dart and correction keeps the selected position when provided", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes);
  startGame(config());
  processBoardUpdate(empty);
  const position = boardPosition(0.02, 0.61);
  assert.deepEqual(position, { x: 0.02, y: -0.61 });
  assert.equal(boardPosition(Number.NaN, 0), undefined);
  assert.equal(boardPosition(2, 0), undefined);
  boardThrows({ ...triple, position });
  assert.deepEqual(getGameState()?.currentVisit.darts[0].position, position);
  const response = await app.inject({ method: "POST", url: "/api/game/correct", payload: {
    index: 0, dart: { segment: 20, multiplier: 1 },
  } });
  assert.equal(response.statusCode, 200);
  assert.equal(getGameState()?.currentVisit.darts[0].position, undefined);
  const clickedPosition = { x: 0.01, y: -0.74 };
  const corrected = await app.inject({ method: "POST", url: "/api/game/correct", payload: {
    index: 0, dart: { segment: 20, multiplier: 1, position: clickedPosition },
  } });
  assert.equal(corrected.statusCode, 200);
  assert.deepEqual(getGameState()?.currentVisit.darts[0].position, clickedPosition);
});

test("Cricket shares the board, counts repeated hits and changes players on takeout", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes);
  startGame(config());
  const current = (await app.inject("/api/game/state?includeCheckouts=true")).json();
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  assert.equal((await post("/api/cricket/start", { names: ["Alex", "Sam"] })).statusCode, 409);
  const started = await post("/api/cricket/start", { names: ["Alex", "Sam"], replaceMatchId: current.matchId });
  assert.equal(started.statusCode, 200);
  const { matchId } = started.json();
  boardThrows(triple);
  processBoardUpdate(empty);
  boardThrows(triple, triple, single);
  boardThrows(triple, triple, single);
  processBoardUpdate({ ...empty, connected: false });
  const state = async () => (await app.inject("/api/game/state?includeCheckouts=true")).json()?.cricket;
  const before = await state();
  assert.equal(before.activePlayerIndex, 0);
  assert.equal(before.players[0].points, 80);
  assert.equal(before.darts.length, 3);
  processBoardUpdate(takeoutFinished);
  processBoardUpdate(takeoutFinished);
  assert.equal((await state()).activePlayerIndex, 1);
  assert.equal((await post("/api/game/start", config())).statusCode, 409);
  assert.equal((await post("/api/cricket/stop", { matchId })).statusCode, 204);
  assert.equal(await state(), undefined);
});

test("Cricket and Around the Cock share dart correction and manual visit completion", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes);
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  const correction = (matchId: string, dartIndex: number, expectedDart: object | null, segment: number, multiplier: number) =>
    post("/api/game/correct", { matchId, visitIndex: 0, dartIndex, expectedDart, dart: { segment, multiplier } });
  const started = await post("/api/cricket/start", { names: ["Alex", "Sam"] });
  const { matchId } = started.json();
  const initial = await correction(matchId, 0, null, 20, 3);
  assert.equal(initial.statusCode, 200);
  assert.equal(initial.json().cricket.players[0].marks[20], 3);
  const changed = await correction(matchId, 0, { segment: 20, multiplier: 3 }, 19, 2);
  assert.equal(changed.json().cricket.players[0].marks[20], 0);
  assert.equal(changed.json().cricket.players[0].marks[19], 2);
  assert.equal((await correction(matchId, 0, { segment: 20, multiplier: 3 }, 20, 1)).statusCode, 409);
  await correction(matchId, 1, null, 20, 1);
  await correction(matchId, 2, null, 20, 1);
  const completed = await post("/api/game/end-visit", { matchId, visitIndex: 0 });
  assert.equal(completed.json().cricket.activePlayerIndex, 1);
  assert.equal((await post("/api/cricket/stop", { matchId })).statusCode, 204);

  const around = await post("/api/training/around/start", { mode: "multi" });
  const aroundId = around.json().matchId;
  assert.equal((await correction(aroundId, 0, null, 1, 3)).json().around.target, 4);
  assert.equal((await correction(aroundId, 1, null, 4, 1)).json().around.target, 5);
  const replayed = await correction(aroundId, 0, { segment: 1, multiplier: 3 }, 1, 1);
  assert.equal(replayed.json().around.target, 2);
  assert.equal(replayed.json().around.dartsThrown, 2);
  await post("/api/training/around/stop", {});
});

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

test("stopping X01 requires the current match and clears its bot and board state", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  const bot = { id: "test-bot", name: "Testbot", averageMin: 20, averageMax: 30 };
  await app.register(gameRoutes, { bots: new Map([[bot.id, bot]]) });
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  const started = await post("/api/game/start", { ...config(), botPlayerIds: [bot.id, null] });
  assert.equal(started.statusCode, 200);
  const { matchId } = started.json();
  assert.equal((await post("/api/game/stop", {})).statusCode, 400);
  assert.equal((await post("/api/game/stop", { matchId })).statusCode, 204);
  playBotStep();
  assert.equal(getGameState(), null);

  const replacement = await post("/api/game/start", { ...config(), botPlayerIds: [null, null] });
  assert.equal(replacement.statusCode, 200);
  assert.equal((await post("/api/game/stop", { matchId })).statusCode, 409);
  boardThrows(single);
  assert.equal(getGameState()?.players[0].remaining, 501);
  processBoardUpdate(empty);
  boardThrows(single);
  assert.equal(getGameState()?.players[0].remaining, 481);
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
  assert.equal(boardControlStatus(), "waiting");
  boardThrows(single, triple);
  assert.equal(getGameState()?.players[0].remaining, 481);
  processBoardUpdate(empty);
  assert.equal(boardControlStatus(), null);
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

test("Autodarts Start wakes stopped detection and resumes a partial visit once the board is ready", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(autodartsRoutes);
  let running = false;
  let startCalls = 0;
  const upstream: typeof fetch = async (url, options) => {
    if (url === "http://127.0.0.1:3180/api/state") return Response.json({ running });
    assert.equal(url, "http://127.0.0.1:3180/api/start");
    assert.equal(options?.method, "PUT");
    startCalls++;
    running = true;
    return new Response(null, { status: 204 });
  };
  t.mock.method(globalThis, "fetch", upstream);
  const start = () => app.inject({ method: "POST", url: "/api/autodarts/start" });

  startGame(config());
  processBoardUpdate(empty);
  boardThrows(single);
  processBoardUpdate({ ...empty, connected: false, status: "stopped" });
  assert.equal((await start()).statusCode, 204);
  assert.equal(boardControlStatus(), "waiting");
  boardThrows(single, triple);
  assert.equal(getGameState()?.players[0].remaining, 481);
  processBoardUpdate({ ...empty, event: "started" });
  assert.equal(boardControlStatus(), null);
  assert.equal(getGameState()?.history.length, 0);
  boardThrows(triple);
  assert.equal(getGameState()?.players[0].remaining, 421);

  const alreadyRunning = await start();
  assert.equal(alreadyRunning.statusCode, 200);
  assert.deepEqual(alreadyRunning.json(), { alreadyRunning: true });
  assert.equal(startCalls, 1);
  boardThrows(triple, single);
  assert.equal(getGameState()?.currentVisit.darts.length, 3);
  assert.equal(getGameState()?.players[0].remaining, 401);
});

test("a new game starts and resets detection, and stop preserves the active visit", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  let preparation: Promise<boolean> | undefined;
  await app.register(gameRoutes, { onGameStarted: () => { preparation = requestBoardControl("prepare"); } });
  await app.register(autodartsRoutes);
  let running = false;
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, options?: RequestInit) => {
    const action = new URL(url).pathname;
    calls.push(`${options?.method ?? "GET"} ${action}`);
    if (action === "/api/state") return Response.json({ running });
    if (action === "/api/start") running = true;
    if (action === "/api/stop") running = false;
    return new Response(null, { status: 204 });
  });
  const post = (url: string, payload?: object) => app.inject({ method: "POST", url, payload });
  assert.equal((await post("/api/game/start", config())).statusCode, 200);
  await preparation;
  assert.deepEqual(calls, ["GET /api/state", "PUT /api/start", "GET /api/state", "POST /api/reset"]);
  assert.equal(boardControlStatus(), "waiting");
  boardThrows(triple);
  assert.equal(getGameState()?.currentVisit.darts.length, 0);
  processBoardUpdate(empty);
  boardThrows(single);

  assert.equal((await post("/api/autodarts/stop")).statusCode, 204);
  assert.equal(calls.at(-1), "PUT /api/stop");
  assert.equal(boardControlStatus(), "stopped");
  processBoardUpdate(takeoutFinished);
  boardThrows(single, triple);
  assert.equal(getGameState()?.players[0].remaining, 481);
  assert.equal(getGameState()?.history.length, 0);

  assert.equal((await post("/api/autodarts/start")).statusCode, 204);
  processBoardUpdate({ ...empty, event: "started" });
  assert.equal(boardControlStatus(), null);
  boardThrows(single);
  assert.equal(getGameState()?.players[0].remaining, 461);

  calls.length = 0;
  assert.equal((await post("/api/game/start", config(301))).statusCode, 200);
  await preparation;
  assert.deepEqual(calls, ["GET /api/state", "POST /api/reset"]);
  processBoardUpdate(empty);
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

test("a missing first dart can be entered while the board is unsynchronised", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes);
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  const start = await post("/api/game/start", { ...config(), botPlayerIds: [null, null] });
  const { matchId } = start.json();
  const correct = (dartIndex: number, segment: number, multiplier: number) => post("/api/game/correct", {
    matchId, visitIndex: 0, dartIndex, expectedDart: null, dart: { segment, multiplier },
  });
  // The board has seen a dart but its array was not yet synchronised to this match.
  boardThrows(single);
  assert.equal(getGameState()?.currentVisit.darts.length, 0);
  assert.equal((await correct(1, 20, 1)).statusCode, 409);
  const entered = await correct(0, 20, 1);
  assert.equal(entered.statusCode, 200);
  assert.equal(entered.json().manualDartInVisit, true);
  assert.equal((await correct(0, 20, 1)).statusCode, 409);
  boardThrows(single, triple);
  assert.equal(getGameState()?.players[0].remaining, 421);
  assert.equal(getGameState()?.currentVisit.darts.length, 2);
  processBoardUpdate(takeoutFinished);
  assert.equal(getGameState()?.history.length, 1);

  const next = await post("/api/game/start", { ...config(40), botPlayerIds: [null, null] });
  const nextId = next.json().matchId;
  processBoardUpdate({ ...empty, connected: false });
  const checkout = await post("/api/game/correct", {
    matchId: nextId, visitIndex: 0, dartIndex: 0, expectedDart: null, dart: { segment: 20, multiplier: 2 },
  });
  assert.equal(checkout.json().currentVisit.checkout, true);
  const ended = await post("/api/game/end-visit", { matchId: nextId, visitIndex: 0 });
  assert.equal(ended.statusCode, 200);
  assert.equal(ended.json().history.length, 1);
  assert.equal(ended.json().manualDartInVisit, false);
  assert.equal((await post("/api/game/end-visit", { matchId: nextId, visitIndex: 0 })).statusCode, 409);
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
  for (let step = 0; step < 500 && !getGameState()?.finished; step++) playBotStep(step * 650);

  const state = getGameState();
  assert.equal(state?.finished, true);
  assert.equal(state?.history.find((visit) => visit.total > 0)?.darts.find((dart) => dart.multiplier > 0)?.multiplier, 2);
  assert.equal(state?.history.at(-1)?.darts.at(-1)?.multiplier, 2);
});

test("X01 leaves the winning human dart visible until removal", () => {
  startGame({ ...config(40), legsToWinSet: 1 });
  processBoardUpdate(empty);
  boardThrows(double);
  assert.equal(getGameState()?.currentVisit.checkout, true);
  processBoardUpdate({ ...takeoutFinished, status: "takeoutInProgress" });
  processBoardUpdate({ ...empty, connected: false });
  assert.equal(getGameState()?.finished, false);
  processBoardUpdate(takeoutFinished);
  assert.equal(getGameState()?.finished, true);
});

test("X01 holds the winning bot dart for 2.5 seconds", (t) => {
  const bot = bots.get("level-1");
  assert.ok(bot);
  t.mock.method(Math, "random", () => 0);
  startGame({ ...config(40), players: [bot.name], legsToWinSet: 1 }, undefined, [bot]);
  playBotStep(100);
  assert.equal(getGameState()?.currentVisit.checkout, true);
  playBotStep(2599);
  assert.equal(getGameState()?.finished, false);
  playBotStep(2600);
  assert.equal(getGameState()?.finished, true);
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

  const withBull = await post("/api/training/around/start", { mode: "multi", playerId: profile.id, bull: true });
  assert.equal(withBull.statusCode, 200);
  assert.equal(withBull.json().bull, true);
  processBoardUpdate(empty);
  for (const segments of [[1, 4, 7], [10, 13, 16]]) {
    boardThrows(...segments.map((segment) => scoringDart(segment, 3)));
    processBoardUpdate(takeoutFinished);
  }
  boardThrows(scoringDart(19, 3), scoringDart(20, 1));
  assert.equal((await read()).target, "bull");
  assert.equal((await read()).finished, false);
  boardThrows(scoringDart(19, 3), scoringDart(20, 1), scoringDart(25, 1));
  assert.equal((await read()).target, null);
  processBoardUpdate(takeoutFinished);
  assert.equal((await read()).finished, true);
  assert.equal((await read()).dartsThrown, 9);
  assert.equal(store.trainingDetails(profile.id)?.results.find((row) => row.variant === "around-multi-bull")?.fewestDarts, 9);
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

test("random checkout ranges combine without duplicates or impossible finishes", () => {
  const selected = checkoutTargets(["easy", "medium"]);
  assert.equal(selected[0], 2);
  assert.equal(selected.at(-1), 100);
  assert.equal(selected.filter((score) => score === 60).length, 1);
  const all = checkoutTargets(["allFinishes"]);
  assert.equal(all.at(-1), 170);
  assert.ok(all.every((score) => getCheckouts(score, 3, "double", 1).length > 0));
  for (const bogey of [159, 162, 163, 165, 166, 168, 169]) {
    assert.equal(all.includes(bogey), false);
  }
});

test("random checkout draws a fresh target after success or the last allowed visit", async (t) => {
  const store = new PlayerStore(":memory:");
  const app = Fastify();
  t.after(async () => {
    await app.close();
    store.close();
  });
  await app.register(gameRoutes, { playerStore: store });
  const profile = store.create("Alex");
  assert.ok(profile);
  t.mock.method(Math, "random", () => 0);
  const post = (url: string, payload?: object) => app.inject({ method: "POST", url, payload });
  const start = (ranges: string[]) => post("/api/training/random-checkout/start", {
    ranges, visits: 2, playerId: profile.id,
  });
  const read = async () => (await app.inject("/api/game/state?includeCheckouts=true")).json().randomCheckout;
  assert.equal((await start([])).statusCode, 400);
  assert.equal((await start(["missing"])).statusCode, 400);
  assert.equal((await start(["easy", "medium"])).statusCode, 200);
  assert.equal((await read()).target, 2);
  const miss = { segment: "MISS", segmentNumber: 0, multiplier: 0, score: 0 };
  const d1 = { segment: "D1", segmentNumber: 1, multiplier: 2, score: 2 };
  processBoardUpdate(empty);
  boardThrows(miss, miss, miss);
  processBoardUpdate(takeoutFinished);
  assert.equal((await read()).visitsLeft, 1);
  boardThrows(d1);
  processBoardUpdate(takeoutFinished);
  assert.equal((await read()).target, 3);
  assert.equal((await read()).cleared, 1);
  assert.equal((await read()).visitsLeft, 2);
  boardThrows(d1);
  processBoardUpdate(takeoutFinished);
  assert.equal((await read()).target, 3);
  boardThrows(d1);
  processBoardUpdate(takeoutFinished);
  assert.equal((await read()).target, 2);
  assert.equal((await read()).failed, 1);
  assert.equal((await read()).visitsLeft, 2);
  const details = store.trainingDetails(profile.id);
  assert.equal(details?.results[0].variant, "random-checkout");
  assert.equal(details?.results[0].totalDarts, 6);
  assert.equal(details?.results[0].bestCheckout, 2);
  boardThrows(miss);
  const stopped = await post("/api/training/random-checkout/stop");
  assert.equal(stopped.statusCode, 200);
  assert.deepEqual(stopped.json(), { cleared: 1, failed: 1 });
  assert.equal(getGameState(), null);

  assert.equal((await start(["easy"])).statusCode, 200);
  processBoardUpdate(empty);
  boardThrows(d1);
  const stoppedOnCheckout = await post("/api/training/random-checkout/stop");
  assert.deepEqual(stoppedOnCheckout.json(), { cleared: 1, failed: 0 });
  assert.equal(getGameState(), null);
});

test("career aliases preserve bot control and protect the active game", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes, { bots });
  const post = (payload: object) => app.inject({ method: "POST", url: "/api/game/start", payload });
  const warmup = await post(config());
  assert.equal(warmup.statusCode, 200);
  const current = (await app.inject("/api/game/state?includeCheckouts=true")).json();
  const payload = {
    ...config(), botPlayerIds: [null, "level-1"], botDisplayNames: [null, "Lea Keller"], bullOff: true,
  };
  assert.equal((await post(payload)).statusCode, 409);
  assert.equal((await app.inject({ method: "POST", url: "/api/game/stop", payload: { matchId: current.matchId } })).statusCode, 204);
  assert.equal((await post({ ...payload, botDisplayNames: ["Human Alias", null] })).statusCode, 400);
  const match = await post(payload);
  assert.equal(match.statusCode, 200);
  assert.equal(match.json().players[1].name, "Lea Keller");
  assert.deepEqual(match.json().botPlayerIds, [1]);
  await app.inject({ method: "POST", url: "/api/game/stop", payload: { matchId: match.json().matchId } });
});

test("career bot range overrides a stronger underlying bot in X01", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(gameRoutes, { bots });
  const post = (payload: object) => app.inject({ method: "POST", url: "/api/game/start", payload });
  const payload = { ...config(), botPlayerIds: ["level-6", null] };
  assert.equal((await post({ ...payload, botAverageRanges: [{ min: 40, max: 30 }, null] })).statusCode, 400);
  assert.equal((await post({ ...payload, botAverageRanges: [null, { min: 1, max: 1 }] })).statusCode, 400);
  const match = await post({ ...payload, botAverageRanges: [{ min: 1, max: 1 }, null] });
  assert.equal(match.statusCode, 200, match.body);
  for (let dart = 0; dart < 3; dart++) playBotStep();
  const visit = getGameState()?.currentVisit;
  assert.equal(visit?.darts.length, 3);
  assert.ok(visit.total <= 3);
  await app.inject({ method: "POST", url: "/api/game/stop", payload: { matchId: match.json().matchId } });
});

test("career bot form stays fixed within a leg and changes at leg or set boundaries", () => {
  const draws = [0.125, 0.875, 0.5];
  const form = withLegForm({ id: "form", name: "Form", averageMin: 24, averageMax: 32 }, () => draws.shift()!).formByLeg!;
  const first = form(1, 1);
  assert.equal(first.averageMin, 25);
  assert.equal(first.averageMax, 25);
  assert.equal(form(1, 1), first);
  assert.equal(form(1, 2).averageMax, 31);
  assert.equal(form(2, 1).averageMax, 28);
  assert.equal(draws.length, 0);
});
