import assert from "node:assert/strict";
import { test } from "node:test";
import {
  careerAverage, createSeason, enterEvent, events, nextEvent, nextOpponent, qualifies, recordResult, skipEvent, standings,
} from "../src/career-season.ts";

const bots = [{ id: "bot", name: "Bot", averageMin: 80, averageMax: 90 }];
const fixed = () => 0.35;
const start = () => createSeason("human", bots, 35);

function playRound(season, matchId, won) {
  assert.ok(nextOpponent(season));
  const running = { ...season, tournament: { ...season.tournament, matchId } };
  assert.equal(recordResult(running, "different", won), running);
  const result = recordResult(running, matchId, won, fixed);
  assert.equal(recordResult(result, matchId, won), result);
  return result;
}

test("season difficulty caps every named opponent even if the configured bot is stronger", () => {
  const season = start();
  assert.ok(season.roster.some(({ name }) => name === "Luke Littler"));
  assert.equal(Math.max(...season.roster.map(({ averageMax }) => averageMax)), 35);
  assert.ok(season.roster.every(({ averageMin, averageMax }) => averageMin > 0 && averageMin <= averageMax));
});

test("floor prizes qualify the player for a higher paying major", () => {
  let season = start();
  assert.equal(qualifies(season, events[3]), false);
  assert.equal(events.length, 10);
  for (let index = 0; index < 3; index++) {
    season = enterEvent(season, fixed);
    assert.equal(skipEvent(season, fixed), season);
    for (let round = 0; round < 3; round++) season = playRound(season, `floor-${index}-${round}`, true);
  }
  assert.deepEqual(standings(season)[0], { id: "human", prize: 3000 });
  assert.equal(nextEvent(season).id, "spring");
  assert.equal(qualifies(season, nextEvent(season)), true);
  season = enterEvent(season, fixed);
  season = playRound(season, "major-quarter", false);
  assert.equal(season.results.at(-1).status, "played");
  assert.equal(season.results.at(-1).prize, 500);
  assert.equal(season.earnings.human, 3500);
  assert.equal(season.tournament, undefined);
});

test("missing qualification simulates the major and the next year archives the previous one", () => {
  let season = start();
  assert.equal(createSeason("human", bots, 50, season), season);
  for (let index = 0; index < events.length; index++) {
    if (nextEvent(season).qualifyingRank) {
      assert.equal(qualifies(season, nextEvent(season)), false);
      assert.equal(enterEvent(season, fixed), season);
    }
    season = skipEvent(season, fixed);
  }
  assert.equal(season.results.filter(({ status }) => status === "unqualified").length, 4);
  assert.equal(season.results.at(-1).event, "championship");
  assert.ok(season.results.at(-1).champion.startsWith("pdc-"));
  assert.equal(nextEvent(season), undefined);
  const second = createSeason("human", bots, 50, season);
  assert.equal(second.number, 2);
  assert.equal(second.maxAverage, 50);
  assert.equal(second.history[0].results.length, 10);
  assert.equal(second.history[0].maxAverage, 35);
  assert.deepEqual(second.earnings, {});
  assert.equal(nextEvent(second).id, "floor-1");
});

test("top four contest a two-round championship for the largest prize", () => {
  let season = { ...start(), results: Array(9).fill(null), earnings: { human: 5000 } };
  season = enterEvent(season, fixed);
  assert.equal(season.tournament.rounds[0].length, 2);
  season = playRound(season, "semi", true);
  season = playRound(season, "final", true);
  assert.equal(season.results.at(-1).prize, 16000);
  assert.equal(season.results.at(-1).champion, "human");
});

test("an early exit stores both sides of the completed draw and the correct floor payout", () => {
  const season = enterEvent(start(), fixed);
  const result = playRound(season, "floor-exit", false);
  const { rounds, prize, champion } = result.results[0];
  assert.deepEqual(rounds.map((round) => round.length), [4, 2, 1]);
  assert.equal(prize, 0);
  assert.ok(rounds[0].some(({ first, second, winner }) => [first, second].includes("human") && winner !== "human"));
  const final = rounds[2][0];
  assert.equal(final.winner, champion);
  assert.equal(result.earnings[champion], 1000);
  for (let index = 1; index < rounds.length; index++) {
    assert.deepEqual(rounds[index].flatMap(({ first, second }) => [first, second]), rounds[index - 1].map(({ winner }) => winner));
  }
});

test("career averages use thrown darts and keep played and simulated results separate", () => {
  const season = enterEvent(start(), fixed);
  const opponent = nextOpponent(season);
  assert.ok(opponent);
  const running = { ...season, tournament: { ...season.tournament, matchId: "scored" } };
  const finished = recordResult(running, "scored", false, fixed, [
    { dartsThrown: 50, pointsScored: 473 }, { dartsThrown: 45, pointsScored: 501 },
  ]);
  assert.equal(careerAverage(finished.statistics.human.played), 473 * 3 / 50);
  assert.equal(careerAverage(finished.statistics[opponent.id].played), 501 * 3 / 45);
  assert.equal(finished.statistics.human.simulated, undefined);
  assert.ok(Object.values(finished.statistics).some(({ simulated }) => careerAverage(simulated) > 0));
  assert.equal(recordResult(finished, "scored", false), finished);
});
