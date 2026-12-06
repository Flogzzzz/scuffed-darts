import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import Fastify from "fastify";
import { gameRoutes } from "../src/routes/game-routes";
import { PlayerStore } from "../src/services/player-store";
import { X01Engine } from "@scuffed-darts/game-engine";

test("local profiles retain completed match statistics across database reopen", async () => {
  const directory = mkdtempSync(fileURLToPath(new URL("../../../data/profile-test-", import.meta.url)));
  const file = join(directory, "players.sqlite");
  const store = new PlayerStore(file);
  const app = Fastify();
  try {
    await app.register(gameRoutes, { playerStore: store });
    const post = (url: string, payload?: object) => app.inject({ method: "POST", url, payload });
    const created = await post("/api/players", { name: "  Alex  " });
    assert.equal(created.statusCode, 201);
    const { id } = created.json();
    assert.equal(created.json().name, "Alex");
    assert.equal((await post("/api/players", { name: "alex" })).statusCode, 409);
    assert.equal((await post("/api/players", { name: " " })).statusCode, 400);

    const config = {
      startScore: 40, inMode: "single", outMode: "double",
      players: ["Ignored", "Gast"], legsToWinSet: 1, setsToWinMatch: 1,
    };
    assert.equal((await post("/api/game/start", { ...config, localPlayerIds: [id, id] })).statusCode, 400);
    const match = await post("/api/game/start", { ...config, localPlayerIds: [id, null] });
    assert.equal(match.statusCode, 200);
    assert.deepEqual(match.json().players.map((player: { name: string }) => player.name), ["Alex", "Gast"]);
    assert.equal((await post("/api/game/throw", { segment: 20, multiplier: 2 })).statusCode, 200);
    assert.equal((await app.inject("/api/players")).json()[0].matches, 0);
    assert.equal((await post("/api/game/end-visit")).json().finished, true);
    assert.equal((await app.inject("/api/players")).json()[0].wins, 1);
    assert.equal((await post("/api/game/undo")).json().finished, false);
    assert.equal((await app.inject("/api/players")).json()[0].matches, 0);
    assert.equal((await post("/api/game/end-visit")).json().finished, true);

    const reopened = new PlayerStore(file);
    try {
      assert.deepEqual(JSON.parse(JSON.stringify(reopened.list())), [{
        id, name: "Alex", matches: 1, wins: 1,
        threeDartAverage: 120, first9Average: 120, checkoutPercentage: 100,
      }]);
    } finally {
      reopened.close();
    }
    const legacy = new DatabaseSync(file);
    try {
      legacy.exec("UPDATE player_match_results SET statistics = json_remove(statistics, '$.hundredPlusVisits')");
      const details = (await app.inject(`/api/players/${id}/statistics`)).json();
      assert.equal(details.threeDartAverage, 120);
      assert.equal(details.hundredPlusVisits, null);
      assert.equal(details.hundredPlusMatches, 0);
    } finally {
      legacy.close();
    }
  } finally {
    await app.close();
    store.close();
    unlinkSync(file);
    rmdirSync(directory);
  }
});

test("profile details combine completed matches and reset only the selected player's saved statistics", async (t) => {
  const store = new PlayerStore(":memory:");
  const app = Fastify();
  t.after(async () => {
    await app.close();
    store.close();
  });
  await app.register(gameRoutes, { playerStore: store });
  const alex = store.create("Alex");
  const sam = store.create("Sam");
  assert.ok(alex && sam);
  const url = `/api/players/${alex.id}/statistics`;
  const post = (url: string, payload?: object) => app.inject({ method: "POST", url, payload });
  const read = async () => (await app.inject(url)).json();
  const start = async (startScore: number) => {
    const response = await post("/api/game/start", {
      startScore, inMode: "single", outMode: "double", players: ["Alex", "Sam"],
      legsToWinSet: 1, setsToWinMatch: 1, localPlayerIds: [alex.id, sam.id],
    });
    assert.equal(response.statusCode, 200);
  };
  const dart = async (segment: number, multiplier: number) => {
    assert.equal((await post("/api/game/throw", { segment, multiplier })).statusCode, 200);
  };

  await start(141);
  await dart(20, 3);
  await dart(20, 3);
  await dart(1, 1);
  assert.equal((await post("/api/game/end-visit")).statusCode, 200);
  await dart(1, 1);
  assert.equal((await post("/api/game/end-visit")).statusCode, 200);
  await dart(10, 2);
  assert.equal((await post("/api/game/end-visit")).json().finished, true);
  await start(40);
  await dart(20, 2);
  assert.equal((await read()).matches, 1);
  assert.equal((await post("/api/game/end-visit")).json().finished, true);

  const combined = await read();
  assert.equal(combined.matches, 2);
  assert.equal(combined.pointsScored, 181);
  assert.equal(combined.dartsThrown, 5);
  assert.equal(combined.threeDartAverage, 108.6);
  assert.equal(combined.hundredPlusVisits, 1);
  assert.equal(combined.hundredPlusMatches, 2);
  assert.equal(combined.checkoutPercentage, 100);

  assert.equal((await app.inject({ method: "DELETE", url: "/api/players/unknown/statistics" })).statusCode, 404);
  const reset = await app.inject({ method: "DELETE", url });
  assert.equal(reset.statusCode, 200);
  assert.equal(reset.json().name, "Alex");
  assert.equal(reset.json().matches, 0);
  assert.equal((await post("/api/game/undo")).json().finished, false);
  assert.equal((await post("/api/game/end-visit")).json().finished, true);
  assert.equal((await read()).matches, 0);
  assert.equal(store.details(sam.id)?.matches, 2);

  await start(40);
  await dart(20, 2);
  assert.equal((await post("/api/game/end-visit")).json().finished, true);
  assert.equal((await read()).matches, 1);
  assert.equal((await read()).hundredPlusVisits, 0);
});

test("player heatmaps group measured hits and reset with X01 statistics", (t) => {
  const store = new PlayerStore(":memory:");
  t.after(() => store.close());
  const player = store.create("Alex");
  assert.ok(player);
  const game = new X01Engine({
    startScore: 160, inMode: "single", outMode: "double",
    players: ["Alex"], legsToWinSet: 1, setsToWinMatch: 1,
  });
  game.throwDart({ segment: 20, multiplier: 3, position: { x: 0.02, y: -0.61 } });
  game.throwDart({ segment: 20, multiplier: 3, position: { x: 0.03, y: -0.62 } });
  game.throwDart({ segment: 20, multiplier: 2 });
  store.saveMatch("heatmap", [player.id], game.endVisit());
  assert.deepEqual(JSON.parse(JSON.stringify(store.details(player.id)?.heatmap)), [
    { x: 0.03125, y: -0.625, count: 2 },
  ]);
  assert.deepEqual(store.resetStatistics(player.id)?.heatmap, []);
});

test("a failed write leaves the final visit open for a retry", async () => {
  class RetryStore extends PlayerStore {
    fail = true;

    override saveMatch(...args: Parameters<PlayerStore["saveMatch"]>) {
      if (this.fail) throw new Error("write failed");
      super.saveMatch(...args);
    }
  }
  const store = new RetryStore(":memory:");
  const player = store.create("Alex");
  assert.ok(player);
  const app = Fastify();
  try {
    await app.register(gameRoutes, { playerStore: store });
    const post = (url: string, payload?: object) => app.inject({ method: "POST", url, payload });
    assert.equal((await post("/api/game/start", {
      startScore: 40, inMode: "single", outMode: "double",
      players: ["Alex"], legsToWinSet: 1, setsToWinMatch: 1, localPlayerIds: [player.id],
    })).statusCode, 200);
    assert.equal((await post("/api/game/throw", { segment: 20, multiplier: 2 })).statusCode, 200);
    assert.equal((await post("/api/game/end-visit")).statusCode, 400);
    const state = (await app.inject("/api/game/state")).json();
    assert.equal(state.finished, false);
    assert.equal(state.currentVisit.checkout, true);
    store.fail = false;
    assert.equal((await post("/api/game/end-visit")).json().finished, true);
    assert.equal(store.list()[0].matches, 1);
  } finally {
    await app.close();
    store.close();
  }
});
