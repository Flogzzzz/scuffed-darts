import { getCheckouts, type X01State } from "@scuffed-darts/game-engine";
import { checkoutTrainingEngine } from "./checkout-training";

export const checkoutRanges = {
  easy: [2, 60],
  medium: [60, 100],
  tonPlus: [100, 140],
  highFinish: [140, 170],
  allFinishes: [2, 170],
} as const;

export type CheckoutRange = keyof typeof checkoutRanges;
let validFinishes: number[] | undefined;

export function checkoutTargets(ranges: readonly CheckoutRange[]) {
  validFinishes ??= Array.from({ length: 169 }, (_, index) => index + 2)
    .filter((score) => getCheckouts(score, 3, "double", 1).length > 0);
  return validFinishes.filter((score) => ranges.some((range) => {
    const [min, max] = checkoutRanges[range];
    return score >= min && score <= max;
  }));
}

export interface RandomCheckoutConfig {
  visits: number;
  ranges: CheckoutRange[];
}

export class RandomCheckout {
  readonly variant = "random-checkout";
  private readonly targets: number[];
  private target: number;
  private dartsThrown = 0;
  private bestCheckout = 0;
  private cleared = 0;
  private failed = 0;
  private notice: "cleared" | "failed" | null = null;

  constructor(private readonly config: RandomCheckoutConfig) {
    this.targets = checkoutTargets(config.ranges);
    this.target = this.draw();
  }

  private draw(previous?: number) {
    const available = this.targets.length > 1 ? this.targets.filter((target) => target !== previous) : this.targets;
    return available[Math.floor(Math.random() * available.length)];
  }

  newTargetEngine() {
    return checkoutTrainingEngine(this.target);
  }

  result() {
    return { cleared: this.cleared, failed: this.failed };
  }

  snapshot(state: X01State) {
    return {
      ...this.config,
      target: this.target,
      visitsLeft: this.config.visits - state.history.length,
      ...this.result(),
      notice: this.notice,
    };
  }

  endVisit(state: X01State, save?: (darts: number, bestCheckout: number) => void) {
    const darts = this.dartsThrown + state.history.at(-1)!.darts.length;
    const best = state.finished ? Math.max(this.bestCheckout, this.target) : this.bestCheckout;
    save?.(darts, best);
    this.dartsThrown = darts;
    this.bestCheckout = best;
    if (state.finished) {
      this.cleared++;
      this.notice = "cleared";
    } else if (state.history.length === this.config.visits) {
      this.failed++;
      this.notice = "failed";
    } else {
      return null;
    }
    this.target = this.draw(this.target);
    return this.newTargetEngine();
  }
}
