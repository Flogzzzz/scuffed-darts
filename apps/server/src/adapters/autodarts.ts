interface AutodartsThrow {
  bed: string;
  bouncer: boolean;
  coordsX: number;
  coordsY: number;
  failed: boolean;
  method: string;
  multiplier: number;
  segmentName: string;
  segmentNumber: number;
}

interface AutodartsState {
  connected: boolean;
  event: string;
  running: boolean;
  status: string;
  throws: AutodartsThrow[];
}

const autodartsUrl = "http://127.0.0.1:3180";

export async function getAutodartsState(): Promise<AutodartsState> {
  const response = await fetch(
    `${autodartsUrl}/api/state`,
    {
    signal: AbortSignal.timeout(2000),
    }
  );

  if (!response.ok) {
    throw new Error("Autodarts API unavailable");
  }

  return await response.json() as AutodartsState;
}

export async function resetAutodarts() {
  const response = await fetch(`${autodartsUrl}/api/reset`, {
    method: "POST",
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) throw new Error(`Autodarts reset: HTTP ${response.status}`);
}
