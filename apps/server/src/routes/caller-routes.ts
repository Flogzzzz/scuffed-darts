import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

const run = promisify(execFile);
const requestSchema = z.object({ text: z.string().trim().min(1).max(240) });
const recordings = new Map<string, Promise<Buffer>>();

const speechScript = `
  $ErrorActionPreference = 'Stop'
  Add-Type -AssemblyName System.Speech
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $audio = New-Object System.IO.MemoryStream
  try {
    $english = @($synth.GetInstalledVoices() | Where-Object {
      $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en'
    })
    $voice = $english | Where-Object { $_.VoiceInfo.Culture.Name -eq 'en-GB' } | Select-Object -First 1
    if (-not $voice) { $voice = $english | Select-Object -First 1 }
    if (-not $voice) { throw 'No English system voice is available' }
    $synth.SelectVoice($voice.VoiceInfo.Name)
    $synth.SetOutputToWaveStream($audio)
    $synth.Speak($env:SCUFFED_CALLER_TEXT)
    $synth.SetOutputToNull()
    [Console]::Write([Convert]::ToBase64String($audio.ToArray()))
  } finally {
    $synth.Dispose()
    $audio.Dispose()
  }
`;

function speak(text: string) {
  const existing = recordings.get(text);
  if (existing) return existing;
  const audio = run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", speechScript], {
    env: { ...process.env, SCUFFED_CALLER_TEXT: text },
    windowsHide: true,
    timeout: 10_000,
    maxBuffer: 2 * 1024 * 1024,
  }).then(({ stdout }) => Buffer.from(stdout.trim(), "base64"));

  if (recordings.size >= 256) {
    const oldest = recordings.keys().next().value;
    if (oldest !== undefined) recordings.delete(oldest);
  }
  recordings.set(text, audio);
  void audio.catch(() => {
    if (recordings.get(text) === audio) recordings.delete(text);
  });
  return audio;
}

export async function callerRoutes(app: FastifyInstance) {
  app.post("/api/caller/speak", async (request, reply) => {
    const parsed = requestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Die Ansage ist leer oder zu lang." });
    if (process.platform !== "win32") {
      return reply.code(503).send({ error: "Die englische Windows-Stimme ist hier nicht verfügbar." });
    }
    try {
      const wave = await speak(parsed.data.text);
      return reply.type("audio/wav").send(wave);
    } catch (error) {
      request.log.warn({ err: error }, "Englische Systemstimme nicht verfügbar");
      return reply.code(503).send({ error: "Keine englische Systemstimme verfügbar." });
    }
  });
}
