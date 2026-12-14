import assert from "node:assert/strict";
import { test } from "node:test";
import { canEnter, createSeason, enterEvent, nextOpponent, recordResult, standings } from "../src/career-season.ts";

const bots = [{ id: "easy", name: "Easy", averageMin: 20, averageMax: 30 }, {
  id: "hard", name: "Hard", averageMin: 60, averageMax: 70,
}];
const fixed = () => 0.35;

function playRound(season, matchId, won) {
  const running = { ...season, tournament: { ...season.tournament, matchId } };
  assert.equal(recordResult(running, "different", won), running);
  const result = recordResult(running, matchId, won, fixed);
  assert.equal(recordResult(result, matchId, won), result);
  return result;
}

test("three tournament wins unlock a top-eight final and retain qualification points", () => {
  let season = createSeason("human", bots, fixed);
  assert.equal(season.roster.length, 12);
  assert.equal(canEnter(season, "final"), false);
  for (const event of ["masters", "club", "regional"]) {
    season = enterEvent(season, event, fixed);
    for (let round = 0; round < 3; round++) {
      assert.ok(nextOpponent(season));
      season = playRound(season, `${event}-${round}`, true);
    }
    assert.equal(season.tournament, undefined);
    assert.equal(canEnter(season, event), false);
  }
  assert.deepEqual(standings(season)[0], { id: "human", points: 48 });
  assert.equal(canEnter(season, "final"), true);
  season = enterEvent(season, "final", fixed);
  assert.equal(season.tournament.rounds[0].length, 4);
  for (let round = 0; round < 3; round++) season = playRound(season, `final-${round}`, true);
  assert.equal(season.results.at(-1).champion, "human");
  assert.equal(standings(season)[0].points, 48);
});

test("an elimination simulates the rest of the bracket and awards placement points once", () => {
  let season = enterEvent(createSeason("human", bots, fixed), "regional", fixed);
  season = playRound(season, "quarterfinal", true);
  assert.equal(season.tournament.rounds.length, 2);
  season = playRound(season, "semifinal", false);
  assert.equal(season.tournament, undefined);
  assert.equal(season.results[0].playerPoints, 4);
  assert.notEqual(season.results[0].champion, "human");
  assert.equal(Object.keys(season.points).length, 8);
});

test("an out-of-range ranking does not unlock the final", () => {
  const season = createSeason("human", bots, fixed);
  season.played = ["club", "regional", "masters"];
  season.points = Object.fromEntries(season.roster.map(({ id }) => [id, 1]));
  assert.equal(enterEvent(season, "final", fixed), season);
});
