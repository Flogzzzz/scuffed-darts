import type { Dart, DartPosition } from "@scuffed-darts/game-engine";

const doubleRadiusMm = 170;
const tieToleranceMm = 1;

export class BullOff {
  private contenders: number[];
  private attempts: { playerIndex: number; distance: number | null; position?: DartPosition }[] = [];
  private dart: Dart | null = null;
  private round = 1;
  private visitIndex = 0;
  private winnerIndex: number | null = null;

  constructor(playerCount: number) {
    this.contenders = Array.from({ length: playerCount }, (_, index) => index);
  }

  get active() { return this.winnerIndex === null; }
  get activePlayerIndex() { return this.winnerIndex ?? this.contenders[this.attempts.length]; }

  snapshot() {
    return {
      round: this.round, visitIndex: this.visitIndex, playerIndex: this.activePlayerIndex,
      attempts: [...this.attempts], dart: this.dart, winnerIndex: this.winnerIndex,
    };
  }

  throw(dart: Dart) {
    if (this.active && !this.dart) this.dart = dart;
  }

  finishHuman(distance?: number | null) {
    const position = distance === undefined ? this.dart?.position : undefined;
    if (position) return this.finishPosition(position);
    if (distance === undefined) return false;
    this.finish(distance);
    return true;
  }

  finishPosition(position: DartPosition) {
    this.finish(Math.hypot(position.x, position.y) * doubleRadiusMm, position);
    return true;
  }

  private finish(distance: number | null, position?: DartPosition) {
    this.attempts.push({ playerIndex: this.activePlayerIndex, distance, position });
    this.dart = null;
    this.visitIndex++;
    if (this.attempts.length < this.contenders.length) return;

    const closest = Math.min(...this.attempts.map((attempt) => attempt.distance ?? Infinity));
    const tied = this.attempts.filter((attempt) => {
      const value = attempt.distance ?? Infinity;
      return value === closest || value - closest <= tieToleranceMm;
    });
    if (tied.length === 1) {
      this.winnerIndex = tied[0].playerIndex;
      return;
    }
    this.contenders = tied.map((attempt) => attempt.playerIndex);
    this.attempts = [];
    this.round++;
  }
}
