import type { CallerCue } from "./caller-events";
import { loadCallerClip } from "./caller-storage";

let context: AudioContext | undefined;
let dartImpact: AudioBuffer | undefined;

function createDartImpact(audio: AudioContext) {
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, Math.ceil(rate * 0.075), rate);
  const samples = buffer.getChannelData(0);
  const fibreFilter = 1 - Math.exp(-2 * Math.PI * 2400 / rate);
  const boardFilter = 1 - Math.exp(-2 * Math.PI * 460 / rate);
  let fibreNoise = 0;
  let boardNoise = 0;
  let dc = 0;
  let peak = 0;

  for (let index = 0; index < samples.length; index++) {
    const time = index / rate;
    const noise = 2 * Math.random() - 1;
    fibreNoise += fibreFilter * (noise - fibreNoise);
    boardNoise += boardFilter * (noise - boardNoise);
    dc += 0.005 * (boardNoise - dc);
    const contact = 0.38 * fibreNoise * Math.exp(-time / 0.0028);
    const board = 0.85 * (boardNoise - dc) * Math.exp(-time / 0.0085);
    const attack = Math.min(1, time / 0.00045);
    const tail = Math.min(1, (samples.length - index - 1) / (rate * 0.005));
    samples[index] = (contact + board) * attack * tail;
    peak = Math.max(peak, Math.abs(samples[index]));
  }
  const level = 0.68 / (peak || 1);
  for (let index = 0; index < samples.length; index++) samples[index] *= level;
  return buffer;
}

async function feedbackContext() {
  if (context && context.state !== "running") {
    const receivedAt = performance.now();
    await context.resume().catch(() => undefined);
    // Don't play buffered impacts long after a browser unlocks audio.
    if (performance.now() - receivedAt > 250) return;
  }
  return context?.state === "running" ? context : undefined;
}

function playNotes(audio: AudioContext, start: number, notes: readonly number[], spacing: number, type: OscillatorType) {
  notes.forEach((frequency, index) => {
    const at = start + index * spacing;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.075, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.08);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    oscillator.start(at);
    oscillator.stop(at + 0.085);
  });
}

export async function playDartFeedback(hits: readonly boolean[]) {
  const context = await feedbackContext();
  if (!context) return;
  dartImpact ??= createDartImpact(context);
  let at = context.currentTime;
  for (const tripleTwenty of hits) {
    if (tripleTwenty) {
      playNotes(context, at, [784, 988, 1175], 0.065, "square");
      at += 0.22;
      continue;
    }
    const impact = context.createBufferSource();
    impact.buffer = dartImpact;
    impact.connect(context.destination);
    impact.onended = () => impact.disconnect();
    impact.start(at);
    at += 0.085;
  }
}
export async function playTurnFeedback(afterDart: boolean) {
  const audio = await feedbackContext();
  if (audio) playNotes(audio, audio.currentTime + (afterDart ? 0.22 : 0), [523, 784], 0.09, "triangle");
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
