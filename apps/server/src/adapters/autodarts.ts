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

export function getCalibratedBoardStream(signal: AbortSignal) {
  return fetch(`${autodartsUrl}/api/streams/calibration`, { signal });
}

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

export async function startAutodarts() {
  const state = await getAutodartsState();
  if (state.running) return false;
  const response = await fetch(`${autodartsUrl}/api/start`, {
    method: "PUT",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Autodarts start: HTTP ${response.status}`);
  return true;
}

export async function stopAutodarts() {
  const response = await fetch(`${autodartsUrl}/api/stop`, {
    method: "PUT",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Autodarts stop: HTTP ${response.status}`);
}

export async function prepareAutodarts() {
  if (await startAutodarts()) {
    const deadline = Date.now() + 5000;
    while (!(await getAutodartsState()).running) {
      if (Date.now() >= deadline) throw new Error("Autodarts wurde nicht rechtzeitig bereit.");
      await new Promise<void>((resolve) => setTimeout(resolve, 200));
    }
  }
  await resetAutodarts();
}
