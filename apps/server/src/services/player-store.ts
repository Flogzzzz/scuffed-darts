import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { X01State } from "@scuffed-darts/game-engine";

const summaryFields = `
  p.id, p.name, COUNT(r.match_id) AS matches,
  COALESCE(SUM(r.won), 0) AS wins,
  COALESCE(3.0 * SUM(json_extract(r.statistics, '$.pointsScored'))
    / NULLIF(SUM(json_extract(r.statistics, '$.dartsThrown')), 0), 0) AS threeDartAverage,
  COALESCE(3.0 * SUM(json_extract(r.statistics, '$.first9Points'))
    / NULLIF(SUM(json_extract(r.statistics, '$.first9Darts')), 0), 0) AS first9Average,
  COALESCE(100.0 * SUM(json_extract(r.statistics, '$.checkoutsHit'))
    / NULLIF(SUM(json_extract(r.statistics, '$.checkoutAttempts')), 0), 0) AS checkoutPercentage
`;

export class PlayerStore {
  private readonly database: DatabaseSync;

  constructor(path: string) {
    this.database = new DatabaseSync(path);
    this.database.exec(`
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS local_players (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        name_key TEXT NOT NULL UNIQUE
      ) STRICT;
      CREATE TABLE IF NOT EXISTS player_match_results (
        match_id TEXT NOT NULL,
        player_id TEXT NOT NULL REFERENCES local_players(id),
        won INTEGER NOT NULL,
        statistics TEXT NOT NULL,
        PRIMARY KEY (match_id, player_id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS player_match_results_player
        ON player_match_results (player_id);
      CREATE TABLE IF NOT EXISTS player_match_stat_exclusions (
        player_id TEXT NOT NULL REFERENCES local_players(id),
        match_id TEXT NOT NULL,
        PRIMARY KEY (player_id, match_id)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS player_training_results (
        session_id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL REFERENCES local_players(id),
        variant TEXT NOT NULL,
        darts INTEGER NOT NULL,
        best_checkout INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS player_training_results_player
        ON player_training_results (player_id);
    `);
  }

  saveTraining(sessionId: string, playerId: string, variant: string, darts: number, bestCheckout = 0) {
    this.database.prepare(`
      INSERT INTO player_training_results (session_id, player_id, variant, darts, best_checkout)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (session_id) DO UPDATE SET
        darts = excluded.darts, best_checkout = excluded.best_checkout
    `).run(sessionId, playerId, variant, darts, bestCheckout);
  }

  trainingDetails(id: string) {
    const name = this.nameFor(id);
    if (!name) return undefined;
    const results = this.database.prepare(`
      SELECT variant, COUNT(*) AS sessions, SUM(darts) AS totalDarts, MIN(darts) AS fewestDarts,
        AVG(darts) AS averageDarts, MAX(best_checkout) AS bestCheckout
      FROM player_training_results
      WHERE player_id = ?
      GROUP BY variant
    `).all(id);
    return { name, results };
  }

  create(name: string) {
    const id = randomUUID();
    const inserted = this.database.prepare(`
      INSERT INTO local_players (id, name, name_key) VALUES (?, ?, ?)
      ON CONFLICT (name_key) DO NOTHING
    `).run(id, name, name.normalize("NFC").toLowerCase());
    return inserted.changes ? { id, name } : null;
  }

  nameFor(id: string) {
    return this.database.prepare(
      "SELECT name FROM local_players WHERE id = ?"
    ).get(id)?.name as string | undefined;
  }

  list() {
    return this.database.prepare(`
      SELECT ${summaryFields}
      FROM local_players p
      LEFT JOIN player_match_results r ON r.player_id = p.id
      GROUP BY p.id
      ORDER BY p.name_key
    `).all();
  }

  details(id: string) {
    const statistics = this.database.prepare(`
      SELECT ${summaryFields},
        COALESCE(SUM(json_extract(r.statistics, '$.dartsThrown')), 0) AS dartsThrown,
        COALESCE(SUM(json_extract(r.statistics, '$.pointsScored')), 0) AS pointsScored,
        COALESCE(SUM(json_extract(r.statistics, '$.visits')), 0) AS visits,
        COALESCE(SUM(json_extract(r.statistics, '$.busts')), 0) AS busts,
        COALESCE(SUM(json_extract(r.statistics, '$.legsWon')), 0) AS legsWon,
        COALESCE(SUM(json_extract(r.statistics, '$.setsWon')), 0) AS setsWon,
        COALESCE(MAX(json_extract(r.statistics, '$.highestVisit')), 0) AS highestVisit,
        COALESCE(SUM(json_extract(r.statistics, '$.checkoutsHit')), 0) AS checkoutsHit,
        COALESCE(SUM(json_extract(r.statistics, '$.checkoutAttempts')), 0) AS checkoutAttempts,
        SUM(json_extract(r.statistics, '$.hundredPlusVisits')) AS hundredPlusVisits,
        COUNT(json_extract(r.statistics, '$.hundredPlusVisits')) AS hundredPlusMatches
      FROM local_players p
      LEFT JOIN player_match_results r ON r.player_id = p.id
      WHERE p.id = ?
      GROUP BY p.id
    `).get(id);
    if (!statistics) return undefined;
    const heatmap = this.database.prepare(`
      SELECT ROUND(json_extract(point.value, '$.x') * 32) / 32.0 AS x,
        ROUND(json_extract(point.value, '$.y') * 32) / 32.0 AS y,
        COUNT(*) AS count
      FROM player_match_results result, json_each(result.statistics, '$.hitPositions') point
      WHERE result.player_id = ?
      GROUP BY x, y
    `).all(id);
    return Object.assign(statistics, { heatmap });
  }

  resetStatistics(id: string) {
    return this.transaction(() => {
      if (!this.nameFor(id)) return undefined;
      this.database.prepare(`
        INSERT OR IGNORE INTO player_match_stat_exclusions (player_id, match_id)
        SELECT player_id, match_id FROM player_match_results WHERE player_id = ?
      `).run(id);
      this.database.prepare("DELETE FROM player_match_results WHERE player_id = ?").run(id);
      return this.details(id);
    });
  }

  private transaction<T>(action: () => T): T {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const result = action();
      this.database.exec("COMMIT");
      return result;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  saveMatch(matchId: string, playerIds: (string | null)[], state: X01State) {
    this.transaction(() => {
      this.database.prepare("DELETE FROM player_match_results WHERE match_id = ?").run(matchId);
      if (state.finished) {
        const insert = this.database.prepare(`
          INSERT INTO player_match_results (match_id, player_id, won, statistics)
          SELECT ?, ?, ?, ?
          WHERE NOT EXISTS (
            SELECT 1 FROM player_match_stat_exclusions WHERE player_id = ? AND match_id = ?
          )
        `);
        state.players.forEach((player, index) => {
          const profile = playerIds[index];
          if (profile) {
            const visits = state.history.filter((visit) => visit.playerId === player.id);
            const hundredPlusVisits = visits.filter((visit) => visit.total >= 100).length;
            const hitPositions = visits.flatMap((visit) => visit.darts.flatMap((dart) => dart.position ? [dart.position] : []));
            const statistics = JSON.stringify({ ...player.statistics, hundredPlusVisits, hitPositions });
            insert.run(matchId, profile, Number(player.id === state.winnerId), statistics, profile, matchId);
          }
        });
      }
    });
  }

  close() {
    this.database.close();
  }
}
