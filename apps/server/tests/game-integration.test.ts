import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import type { X01Config } from "@scuffed-darts/game-engine";
import type { BoardThrow, BoardUpdate } from "../src/adapters/autodarts-poller";
import { gameRoutes } from "../src/routes/game-routes";
import { processBoardUpdate } from "../src/services/game-integration";
import { getGameState, startGame } from "../src/services/game-service";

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
