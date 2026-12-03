import type { Dart } from "@scuffed-darts/game-engine";

export type AroundMode = "single" | "multi";

export class AroundTheCock {
  private target = 1;
  private dartsThrown = 0;
  private visitIndex = 0;
  private darts: Dart[] = [];
  private finished = false;

  constructor(readonly mode: AroundMode, readonly playerName: string) {}

  snapshot() {
    return {
      mode: this.mode,
      playerName: this.playerName,
      target: this.target,
      dartsThrown: this.dartsThrown,
      visitIndex: this.visitIndex,
      darts: [...this.darts],
      completed: this.target > 20 || this.darts.length === 3,
      finished: this.finished,
    };
  }

  throwDart(dart: Dart) {
    this.darts.push(dart);
    this.dartsThrown++;
    if (dart.segment === this.target) {
      this.target += this.mode === "single" ? 1 : dart.multiplier;
    }
  }

  endVisit() {
    this.visitIndex++;
    this.finished = this.target > 20;
    if (!this.finished) this.darts = [];
  }
}
