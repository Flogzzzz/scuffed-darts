import type { CallerCue } from "./caller-events";
import { loadCallerClip } from "./caller-storage";

let context: AudioContext | undefined;
let dartImpact: AudioBuffer | undefined;

function createDartImpact(audio: AudioContext) {
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, Math.ceil(rate * 0.075), rate);
  const samples = buffer.getChannelData(0);
  const contactFilter = 1 - Math.exp(-2 * Math.PI * 3600 / rate);
  const bodyFilter = 1 - Math.exp(-2 * Math.PI * 780 / rate);
  let filteredNoise = 0;
  let lowNoise = 0;
  let peak = 0;

  for (let index = 0; index < samples.length; index++) {
    const time = index / rate;
    filteredNoise += contactFilter * (2 * Math.random() - 1 - filteredNoise);
    lowNoise += bodyFilter * (filteredNoise - lowNoise);
    const contact = 0.62 * (filteredNoise - lowNoise) * Math.exp(-time / 0.004);
    const board = 0.24 * lowNoise * Math.exp(-time / 0.013)
      + 0.16 * Math.sin(2 * Math.PI * 220 * time) * Math.exp(-time / 0.011);
    const attack = Math.min(1, time / 0.00045);
    const tail = Math.min(1, (samples.length - index - 1) / (rate * 0.005));
    samples[index] = (contact + board) * attack * tail;
    peak = Math.max(peak, Math.abs(samples[index]));
  }
  const level = 0.68 / peak;
  for (let index = 0; index < samples.length; index++) samples[index] *= level;
  return buffer;
}

export async function playDartFeedback(count: number) {
  if (context && context.state !== "running") {
    const receivedAt = performance.now();
    await context.resume().catch(() => undefined);
    // Don't play buffered impacts long after a browser unlocks audio.
    if (performance.now() - receivedAt > 250) return;
  }
  if (context?.state !== "running") return;
  dartImpact ??= createDartImpact(context);
  for (let index = 0; index < Math.min(count, 3); index++) {
    const impact = context.createBufferSource();
    impact.buffer = dartImpact;
    impact.connect(context.destination);
    impact.onended = () => impact.disconnect();
    impact.start(context.currentTime + index * 0.085);
  }
}
let source: AudioBufferSourceNode | undefined;
let queue = Promise.resolve();
let playbackId = 0;
let finishSpeech: ((played: boolean) => void) | undefined;

export async function unlockCaller() {
  if (typeof AudioContext === "undefined") return;
  context ??= new AudioContext();
  if (context.state !== "running") await context.resume();
}

export function cancelCaller() {
  playbackId++;
  queue = Promise.resolve();
  source?.stop();
  source = undefined;
  finishSpeech?.(false);
  window.speechSynthesis?.cancel();
}

async function playClip(clip: Blob, id: number) {
  if (!context || context.state !== "running") return;
  const buffer = await context.decodeAudioData(await clip.arrayBuffer());
  if (id !== playbackId) return;
  const current = context.createBufferSource();
  current.buffer = buffer;
  current.connect(context.destination);
  source = current;
  await new Promise<void>((resolve) => {
    current.onended = () => {
      if (source === current) source = undefined;
      current.disconnect();
      resolve();
    };
    current.start();
  });
}

function speak(text: string) {
  const synthesis = window.speechSynthesis;
  const available = synthesis?.getVoices().filter((voice) => voice.localService && /^en(?:-|$)/i.test(voice.lang));
  const voice = available?.find((item) => item.lang === "en-GB") ?? available?.[0];
  if (!voice || !text) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    const done = (played: boolean) => {
      clearTimeout(timeout);
      if (finishSpeech === done) finishSpeech = undefined;
      resolve(played);
    };
    const timeout = setTimeout(() => {
      const isCurrent = finishSpeech === done;
      done(false);
      if (isCurrent) synthesis.cancel();
    }, 12_000);
    finishSpeech = done;
    utterance.onend = () => done(true);
    utterance.onerror = () => done(false);
    synthesis.speak(utterance);
  });
}

async function speakWithFallback(text: string, id: number) {
  if (!text || id !== playbackId) return;
  const played = await speak(text);
  if (played || id !== playbackId) return;
  if (context?.state !== "running") throw new Error("Der Browser hat die Tonausgabe blockiert.");

  const response = await fetch("/api/caller/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error("Keine englische Browser- oder Windows-Stimme verfügbar.");
  const clip = await response.blob();
  if (id === playbackId) await playClip(clip, id);
}

type AudioItem = { clip: Blob; text: string } | { text: string };

async function resolveCue(profileId: string, cue: CallerCue, speechFallback: boolean): Promise<AudioItem[]> {
  for (const key of cue.keys) {
    const clip = await loadCallerClip(profileId, key).catch(() => undefined);
    if (clip) return [{ clip, text: cue.text }];
  }
  if (cue.parts) {
    const parts = await Promise.all(cue.parts.map((part) => resolveCue(profileId, part, speechFallback)));
    if (speechFallback || parts.every((items) => items.length)) return parts.flat();
    const generic = await loadCallerClip(profileId, "game-shot").catch(() => undefined);
    return generic ? [{ clip: generic, text: "Game shot" }] : [];
  }
  return speechFallback ? [{ text: cue.text }] : [];
}

export function enqueueCaller(profileId: string, cues: CallerCue[], speechFallback: boolean) {
  const id = playbackId;
  queue = queue.catch(() => undefined).then(async () => {
    if (id !== playbackId) return;
    const items = (await Promise.all(cues.map((cue) => resolveCue(profileId, cue, speechFallback)))).flat();
    let pendingSpeech: string[] = [];
    for (const item of items) {
      if (id !== playbackId) return;
      if (!("clip" in item) || context?.state !== "running") {
        if (speechFallback) pendingSpeech.push(item.text);
        continue;
      }
      await speakWithFallback(pendingSpeech.join(" "), id).catch(() => undefined);
      pendingSpeech = [];
      if (id !== playbackId) return;
      try {
        await playClip(item.clip, id);
      } catch {
        if (speechFallback) pendingSpeech.push(item.text);
      }
    }
    if (id === playbackId) await speakWithFallback(pendingSpeech.join(" "), id).catch(() => undefined);
  });
}

export async function previewSystemVoice() {
  cancelCaller();
  const id = playbackId;
  await unlockCaller();
  await speakWithFallback("One hundred and eighty. Game on!", id);
}

export async function previewCallerClip(profileId: string, key: string) {
  cancelCaller();
  const id = playbackId;
  await unlockCaller();
  const clip = await loadCallerClip(profileId, key);
  if (!clip) throw new Error("Für diese Ansage ist keine Aufnahme gespeichert.");
  await playClip(clip, id);
}
