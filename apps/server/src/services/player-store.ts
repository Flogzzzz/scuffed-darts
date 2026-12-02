import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { X01State } from "@scuffed-darts/game-engine";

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
    `);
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
      SELECT p.id, p.name, COUNT(r.match_id) AS matches,
        COALESCE(SUM(r.won), 0) AS wins,
        COALESCE(3.0 * SUM(json_extract(r.statistics, '$.pointsScored'))
          / NULLIF(SUM(json_extract(r.statistics, '$.dartsThrown')), 0), 0) AS threeDartAverage,
        COALESCE(3.0 * SUM(json_extract(r.statistics, '$.first9Points'))
          / NULLIF(SUM(json_extract(r.statistics, '$.first9Darts')), 0), 0) AS first9Average,
        COALESCE(100.0 * SUM(json_extract(r.statistics, '$.checkoutsHit'))
          / NULLIF(SUM(json_extract(r.statistics, '$.checkoutAttempts')), 0), 0) AS checkoutPercentage
      FROM local_players p
      LEFT JOIN player_match_results r ON r.player_id = p.id
      GROUP BY p.id
      ORDER BY p.name_key
    `).all();
  }

  saveMatch(matchId: string, playerIds: (string | null)[], state: X01State) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      this.database.prepare("DELETE FROM player_match_results WHERE match_id = ?").run(matchId);
      if (state.finished) {
        const insert = this.database.prepare(`
          INSERT INTO player_match_results (match_id, player_id, won, statistics)
          VALUES (?, ?, ?, ?)
        `);
        state.players.forEach((player, index) => {
          const profile = playerIds[index];
          if (profile) {
            insert.run(matchId, profile, Number(player.id === state.winnerId), JSON.stringify(player.statistics));
          }
        });
      }
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  close() {
    this.database.close();
  }
}
