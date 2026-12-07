import type { CallerCue } from "./caller-events";
import { loadCallerClip } from "./caller-storage";

let context: AudioContext | undefined;

export function playDartFeedback(count: number) {
  if (context?.state !== "running") return;
  for (let index = 0; index < Math.min(count, 3); index++) {
    const start = context.currentTime + index * 0.075;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.frequency.setValueAtTime(680, start);
    tone.frequency.exponentialRampToValueAtTime(330, start + 0.045);
    volume.gain.setValueAtTime(0.065, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.055);
    tone.connect(volume).connect(context.destination);
    tone.start(start);
    tone.stop(start + 0.06);
    tone.onended = () => { tone.disconnect(); volume.disconnect(); };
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
