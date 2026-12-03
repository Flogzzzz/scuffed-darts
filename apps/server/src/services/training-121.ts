import type { X01State } from "@scuffed-darts/game-engine";
import { checkoutTrainingEngine } from "./checkout-training";

const startTarget = 121;

export interface Training121Config {
  visits: number;
  checkpointMode: "none" | "full" | "light";
}

export class Training121 {
  readonly variant = "121";
  private target = startTarget;
  private checkpoint: number | null = null;
  private notice: "checkpoint" | "advanced" | "lightReset" | "failed" | null = null;
  private dartsThrown = 0;
  private bestCheckout = 0;

  constructor(private readonly config: Training121Config) {}

  newTargetEngine() {
    return checkoutTrainingEngine(this.target);
  }

  snapshot(state: X01State) {
    return {
      ...this.config,
      target: this.target,
      checkpoint: this.checkpoint,
      visitsLeft: this.config.visits - state.history.length,
      notice: this.notice,
    };
  }

  endVisit(state: X01State, save?: (darts: number, bestCheckout: number) => void) {
    const darts = this.dartsThrown + state.history.at(-1)!.darts.length;
    const best = state.finished ? Math.max(this.bestCheckout, this.target) : this.bestCheckout;
    save?.(darts, best);
    this.dartsThrown = darts;
    this.bestCheckout = best;
    const visitsLeft = this.config.visits - state.history.length;
    if (state.finished) {
      if (this.config.checkpointMode === "light" && visitsLeft === 0) {
        this.target = startTarget;
        this.checkpoint = null;
        this.notice = "lightReset";
      } else {
        this.target++;
        const saveCheckpoint = this.config.checkpointMode !== "none";
        if (saveCheckpoint) this.checkpoint = this.target;
        this.notice = saveCheckpoint ? "checkpoint" : "advanced";
      }
    } else if (visitsLeft === 0) {
      this.target = this.checkpoint ?? startTarget;
      this.notice = "failed";
    } else {
      return null;
    }
    return this.newTargetEngine();
  }
}
