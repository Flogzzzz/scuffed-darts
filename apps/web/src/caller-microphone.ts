export async function callerMicrophones() {
  const devices = await navigator.mediaDevices?.enumerateDevices() ?? [];
  return devices.filter(({ kind, deviceId }) =>
    kind === "audioinput" && deviceId && deviceId !== "default" && deviceId !== "communications");
}

export function microphoneLevel(stream: MediaStream, update: (level: number) => void) {
  const context = new AudioContext();
  try {
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let frame = 0;
    function measure() {
      analyser.getFloatTimeDomainData(samples);
      const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
      update(Math.min(peak, 1));
      frame = requestAnimationFrame(measure);
    }
    void context.resume().catch(() => undefined);
    frame = requestAnimationFrame(measure);
    return () => {
      cancelAnimationFrame(frame);
      source.disconnect();
      void context.close().catch(() => undefined);
    };
  } catch (error) {
    void context.close().catch(() => undefined);
    throw error;
  }
}
