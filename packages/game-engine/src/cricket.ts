import { isValidDart } from "./x01/checkout";
import type { Dart } from "./x01/types";

export const cricketTargets = [20, 19, 18, 17, 16, 15, 25] as const;
type CricketTarget = typeof cricketTargets[number];

interface CricketPlayer {
  name: string;
  points: number;
  marks: Record<CricketTarget, number>;
}

export class CricketEngine {
  private readonly players: CricketPlayer[];
  private darts: Dart[] = [];
  private activePlayerIndex = 0;
  private visitIndex = 0;
  private completedDarts = 0;
  private winnerIndex: number | null = null;
  private visitStart: CricketPlayer[];
  private finished = false;

  constructor(names: readonly [string, string]) {
    this.players = names.map((name) => ({
      name,
      points: 0,
      marks: { 20: 0, 19: 0, 18: 0, 17: 0, 16: 0, 15: 0, 25: 0 },
    }));
    this.visitStart = this.copyPlayers();
  }

  private copyPlayers() {
    return this.players.map((player) => ({ ...player, marks: { ...player.marks } }));
  }

  snapshot() {
    return {
      players: this.copyPlayers(),
      darts: [...this.darts],
      dartsThrown: this.completedDarts + this.darts.length,
      activePlayerIndex: this.activePlayerIndex,
      visitPoints: this.players[this.activePlayerIndex].points - this.visitStart[this.activePlayerIndex].points,
      visitIndex: this.visitIndex,
      winnerIndex: this.winnerIndex,
      finished: this.finished,
      completed: this.darts.length === 3 || this.winnerIndex !== null,
    };
  }

  correctDart(index: number, dart: Dart) {
    if (this.finished || !this.darts[index] || !isValidDart(dart)) return;
    const darts = [...this.darts];
    darts[index] = dart;
    this.players.splice(0, this.players.length, ...this.visitStart.map((player) => ({ ...player, marks: { ...player.marks } })));
    this.winnerIndex = null;
    this.darts = [];
    for (const hit of darts) this.throwDart(hit);
  }

  throwDart(dart: Dart) {
    if (this.winnerIndex !== null || this.darts.length === 3 || !isValidDart(dart)) return;
    this.darts.push(dart);
    const target = cricketTargets.find((segment) => segment === dart.segment);
    if (target === undefined) return;
    const player = this.players[this.activePlayerIndex];
    const opponent = this.players[1 - this.activePlayerIndex];
    const total = player.marks[target] + dart.multiplier;
    player.marks[target] = Math.min(3, total);
    if (opponent.marks[target] < 3) player.points += Math.max(0, total - 3) * target;
    if (player.points >= opponent.points && cricketTargets.every((segment) => player.marks[segment] === 3)) {
      this.winnerIndex = this.activePlayerIndex;
    }
  }

  endVisit() {
    if (this.winnerIndex !== null && !this.finished) {
      this.finished = true;
      this.visitIndex++;
      return this.visitIndex;
    }
    if (this.winnerIndex === null && this.darts.length > 0) {
      this.completedDarts += this.darts.length;
      this.activePlayerIndex = 1 - this.activePlayerIndex;
      this.darts = [];
      this.visitIndex++;
      this.visitStart = this.copyPlayers();
    }
    return this.visitIndex;
  }
}
