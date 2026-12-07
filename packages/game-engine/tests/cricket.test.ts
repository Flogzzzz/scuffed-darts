import { describe, expect, it } from "vitest";
import { CricketEngine, type Dart } from "../src";

describe("Cricket", () => {
  it("counts actual darts across a partial visit without counting corrections twice", () => {
    const game = new CricketEngine(["Alex", "Sam"]);
    game.throwDart({ segment: 20, multiplier: 1 });
    game.correctDart(0, { segment: 19, multiplier: 1 });
    game.endVisit();
    expect(game.snapshot().dartsThrown).toBe(1);
    game.throwDart({ segment: 20, multiplier: 1 });
    expect(game.snapshot().dartsThrown).toBe(2);
  });
  it("scores only excess marks and only while the opponent has the target open", () => {
    const game = new CricketEngine(["Alex", "Sam"]);
    game.throwDart({ segment: 20, multiplier: 2 });
    game.throwDart({ segment: 20, multiplier: 3 });
    game.throwDart({ segment: 14, multiplier: 3 });
    game.throwDart({ segment: 19, multiplier: 3 });
    expect(game.snapshot().players[0]).toMatchObject({ points: 40, marks: { 20: 3, 19: 0 } });
    expect(game.snapshot().completed).toBe(true);
    expect(game.endVisit()).toBe(1);

    game.throwDart({ segment: 20, multiplier: 3 });
    game.throwDart({ segment: 20, multiplier: 3 });
    game.throwDart({ segment: 25, multiplier: 2 });
    expect(game.snapshot().players[1]).toMatchObject({ points: 0, marks: { 20: 3, 25: 2 } });
  });

  it("requires at least a tie and wins immediately once all targets qualify", () => {
    const game = new CricketEngine(["Alex", "Sam"]);
    const hit = (segment: number, multiplier: Dart["multiplier"] = 3) => game.throwDart({ segment, multiplier });
    [20, 19, 18].forEach((segment) => hit(segment));
    game.endVisit();
    hit(17);
    hit(17, 1);
    hit(0, 0);
    game.endVisit();
    [17, 16, 15].forEach((segment) => hit(segment));
    game.endVisit();
    hit(0, 0);
    game.endVisit();
    hit(25, 2);
    hit(25, 1);
    expect(game.snapshot()).toMatchObject({ winnerIndex: null, finished: false });
    hit(25, 2);
    expect(game.snapshot().players[0].points).toBe(50);
    expect(game.snapshot()).toMatchObject({ winnerIndex: 0, completed: true, finished: false });
    game.correctDart(2, { segment: 0, multiplier: 0 });
    expect(game.snapshot()).toMatchObject({ winnerIndex: null, completed: true, finished: false });
    expect(game.snapshot().players[0].points).toBe(0);
    game.correctDart(2, { segment: 25, multiplier: 2 });
    game.endVisit();
    expect(game.snapshot()).toMatchObject({ winnerIndex: 0, finished: true });
  });
});
