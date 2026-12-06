import {
  describe,
  it,
  expect,
} from "vitest";

import {
  X01Engine,
  getCheckouts,
  dartName,
  dartScore,
  isValidOut,
  type X01Config,
} from "../src";
import { doubleOutTable } from "../src/x01/double-out-table";

function createGame(
  overrides: Partial<X01Config> = {}
) {
  return new X01Engine({
    startScore: 501,
    inMode: "single",
    outMode: "double",
    players: ["Player 1", "Player 2"],
    legsToWinSet: 1,
    setsToWinMatch: 1,
    ...overrides,
  });
}

describe("X01 Engine", () => {
  it("starts with 501 points", () => {
    const game = createGame();

    expect(
      game.getState().players[0].remaining
    ).toBe(501);
  });

  it("scores a triple 20 correctly", () => {
    const game = createGame();

    game.throwDart({
      segment: 20,
      multiplier: 3,
    });

    expect(
      game.getState().players[0].remaining
    ).toBe(441);
  });

  it("switches players after a completed visit", () => {
    const game = createGame();

    for (let i = 0; i < 3; i++) {
      game.throwDart({
        segment: 20,
        multiplier: 1,
      });
    }

    game.endVisit();

    expect(
      game.getState().activePlayerIndex
    ).toBe(1);
  });

  it("resets the entire visit after a bust", () => {
    const game = createGame({
      startScore: 40,
    });

    game.throwDart({
      segment: 20,
      multiplier: 1,
    });

    game.throwDart({
      segment: 20,
      multiplier: 3,
    });

    expect(
      game.getState().currentVisit.bust
    ).toBe(true);

    expect(
      game.getState().players[0].remaining
    ).toBe(40);
  });

  it("rejects single checkout in double out", () => {
    const game = createGame({
      startScore: 20,
    });

    game.throwDart({
      segment: 20,
      multiplier: 1,
    });

    expect(
      game.getState().currentVisit.bust
    ).toBe(true);
  });

  it("supports double in", () => {
    const game = createGame({
      inMode: "double",
    });

    game.throwDart({
      segment: 20,
      multiplier: 3,
    });

    expect(
      game.getState().players[0].remaining
    ).toBe(501);

    game.throwDart({
      segment: 20,
      multiplier: 2,
    });

    expect(
      game.getState().players[0].remaining
    ).toBe(461);
  });

  it("supports master in", () => {
    const game = createGame({
      inMode: "master",
    });

    game.throwDart({
      segment: 20,
      multiplier: 3,
    });

    expect(
      game.getState().players[0].remaining
    ).toBe(441);
  });

  it("supports master out", () => {
    const game = createGame({
      startScore: 60,
      outMode: "master",
    });

    game.throwDart({
      segment: 20,
      multiplier: 3,
    });

    game.endVisit();

    expect(game.getState().finished).toBe(true);
  });

  it("supports single out", () => {
    const game = createGame({
      startScore: 20,
      outMode: "single",
    });

    game.throwDart({
      segment: 20,
      multiplier: 1,
    });

    game.endVisit();

    expect(game.getState().finished).toBe(true);
  });

  it("accepts bull as double out", () => {
    const game = createGame({
      startScore: 50,
    });

    game.throwDart({
      segment: 25,
      multiplier: 2,
    });

    game.endVisit();

    expect(game.getState().winnerId).toBe(0);
  });

  it("supports undo", () => {
    const game = createGame();

    game.throwDart({
      segment: 20,
      multiplier: 3,
    });

    game.undo();

    expect(
      game.getState().players[0].remaining
    ).toBe(501);
  });

  it("supports dart corrections", () => {
    const game = createGame();

    game.throwDart({
      segment: 1,
      multiplier: 1,
    });

    game.correctDart(0, {
      segment: 20,
      multiplier: 3,
    });

    expect(
      game.getState().players[0].remaining
    ).toBe(441);
  });

  it("calculates averages", () => {
    const game = createGame();

    for (let i = 0; i < 3; i++) {
      game.throwDart({
        segment: 20,
        multiplier: 3,
      });
    }

    game.endVisit();

    const stats = game.getStatistics(0);

    expect(stats.threeDartAverage).toBe(180);
    expect(stats.first9Average).toBe(180);
  });

  it("calculates checkout percentage", () => {
    const game = createGame({
      startScore: 40,
    });

    game.throwDart({
      segment: 0,
      multiplier: 0,
    });

    game.throwDart({
      segment: 20,
      multiplier: 2,
    });

    game.endVisit();

    expect(
      game.getStatistics(0).checkoutPercentage
    ).toBe(50);
  });

  it("supports legs and sets", () => {
    const game = createGame({
      startScore: 40,
      players: ["Player 1"],
      legsToWinSet: 2,
      setsToWinMatch: 2,
    });

    for (let i = 0; i < 4; i++) {
      game.throwDart({
        segment: 20,
        multiplier: 2,
      });

      game.endVisit();
    }

    expect(game.getState().finished).toBe(true);

    expect(
      game.getState().players[0].sets
    ).toBe(2);

    expect(
      game.getStatistics(0).legsWon
    ).toBe(4);
  });

  it("supports four players", () => {
    const game = createGame({
      players: ["A", "B", "C", "D"],
    });

    for (let i = 0; i < 4; i++) {
      game.throwDart({
        segment: 20,
        multiplier: 1,
      });

      game.endVisit();
    }

    expect(
      game.getState().activePlayerIndex
    ).toBe(0);
  });

  it("calculates a 170 checkout", () => {
    const routes = getCheckouts(
      170,
      3,
      "double"
    );

    expect(routes.length).toBeGreaterThan(0);

    for (const route of routes) {
      expect(
        route.reduce(
          (sum, dart) => sum + dartScore(dart),
          0
        )
      ).toBe(170);

      expect(
        isValidOut(
          route[route.length - 1],
          "double"
        )
      ).toBe(true);
    }
  });

  it("rejects a 169 double out checkout", () => {
    expect(
      getCheckouts(169, 3, "double")
    ).toHaveLength(0);
  });

  it("uses every table route as the first Double Out suggestion", () => {
    for (const [remaining, expected] of Object.entries(doubleOutTable)) {
      const [first] = getCheckouts(Number(remaining), 3, "double", 1);
      expect(first?.map(dartName).join(" "), remaining).toBe(expected);
    }
  });

  it("recommends the table route for the remaining score and available darts", () => {
    const game = createGame({ startScore: 121 });
    const first = () => game.getCheckoutRecommendations()[0]?.map(dartName);
    expect(first()).toEqual(["T20", "T11", "D14"]);
    game.throwDart({ segment: 20, multiplier: 3 });
    expect(first()).toEqual(["SB", "D18"]);
    expect(getCheckouts(50, 2, "double").slice(0, 2).map((path) => path.map(dartName)))
      .toEqual([["S10", "D20"], ["DB"]]);
    expect(getCheckouts(50, 1, "double")[0].map(dartName)).toEqual(["DB"]);
    expect(getCheckouts(50, 2, "master")[0].map(dartName)).toEqual(["DB"]);
    expect(getCheckouts(99, 2, "double")).toEqual([]);
  });
});
