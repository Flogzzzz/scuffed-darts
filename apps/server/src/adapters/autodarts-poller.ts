import { getAutodartsState } from "./autodarts";

export interface BoardThrow {
  segment: string;
  segmentNumber: number;
  multiplier: number;
  score: number;
}

export interface BoardUpdate {
  connected: boolean;
  status: string;
  event: string;
  throws: BoardThrow[];
  total: number;
}

export function startAutodartsPolling(
  onUpdate: (update: BoardUpdate) => void
) {
  let previousUpdate = "";

  async function poll() {
    let update: BoardUpdate;

    try {
      const state = await getAutodartsState();

      const throws = state.throws.map((dart) => {
        const miss = dart.failed || dart.bouncer;

        return {
          segment: miss ? "MISS" : dart.segmentName,
          segmentNumber: miss ? 0 : dart.segmentNumber,
          multiplier: miss ? 0 : dart.multiplier,
          score: miss
            ? 0
            : dart.segmentNumber * dart.multiplier,
        };
      });

      update = {
        connected: state.connected && state.running,
        status: state.status,
        event: state.event,
        throws,
        total: throws.reduce(
          (sum, dart) => sum + dart.score,
          0
        ),
      };
    } catch {
      update = {
        connected: false,
        status: "offline",
        event: "offline",
        throws: [],
        total: 0,
      };
    }

    const serialized = JSON.stringify(update);

    if (serialized !== previousUpdate) {
      previousUpdate = serialized;

      console.log("[Autodarts]", update);
    }

    onUpdate(update);

    setTimeout(poll, 200);
  }

  void poll();
}