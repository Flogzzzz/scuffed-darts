import type { Dart } from "@scuffed-darts/game-engine";

export type AroundMode = "single" | "multi";

export class AroundTheCock {
  private target: number | "bull" | null = 1;
  private dartsThrown = 0;
  private visitIndex = 0;
  private darts: Dart[] = [];
  private visitStartTarget: number | "bull" | null = 1;
  private finished = false;

  constructor(readonly mode: AroundMode, readonly playerName: string, readonly bull: boolean) {}

  snapshot() {
    return {
      mode: this.mode,
      playerName: this.playerName,
      bull: this.bull,
      target: this.target,
      dartsThrown: this.dartsThrown,
      visitIndex: this.visitIndex,
      darts: [...this.darts],
      completed: this.target === null || this.darts.length === 3,
      finished: this.finished,
    };
  }

  throwDart(dart: Dart) {
    if (this.finished || this.target === null || this.darts.length === 3) return;
    this.darts.push(dart);
    this.dartsThrown++;
    if (this.target === "bull" && dart.segment === 25) {
      this.target = null;
    } else if (typeof this.target === "number" && dart.segment === this.target) {
      const next = this.target + (this.mode === "single" ? 1 : dart.multiplier);
      this.target = next <= 20 ? next : this.bull ? "bull" : null;
    }
  }

  correctDart(index: number, dart: Dart) {
    const darts = [...this.darts];
    darts[index] = dart;
    this.dartsThrown -= this.darts.length;
    this.darts = [];
    this.target = this.visitStartTarget;
    for (const hit of darts) this.throwDart(hit);
  }

  endVisit() {
    this.visitIndex++;
    this.finished = this.target === null;
    this.visitStartTarget = this.target;
    if (!this.finished) this.darts = [];
  }
}
