import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import test from "node:test";
import Fastify from "fastify";
import { gameRoutes } from "../src/routes/game-routes";
import { PlayerStore } from "../src/services/player-store";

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
  } finally {
    await app.close();
    store.close();
    unlinkSync(file);
    rmdirSync(directory);
  }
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
