import { readFileSync } from "node:fs";
import { z } from "zod";
import { dartScore, type Dart, type DartPosition, type X01State } from "@scuffed-darts/game-engine";

const botDefinition = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(1).max(60),
  averageMin: z.number().int().min(1).max(180),
  averageMax: z.number().int().min(1).max(180),
}).refine((bot) => bot.averageMax >= bot.averageMin, {
  message: "averageMax muss mindestens averageMin entsprechen.",
});

export type BotDefinition = z.infer<typeof botDefinition>;

export type MatchBot = BotDefinition & { formByLeg?: (set: number, leg: number) => BotDefinition };

export function withLegForm(bot: BotDefinition, random = Math.random): MatchBot {
  let form: { set: number; leg: number; bot: BotDefinition } | undefined;
  return {
    ...bot,
    formByLeg(set, leg) {
      if (form?.set !== set || form.leg !== leg) {
        const average = bot.averageMin + random() * (bot.averageMax - bot.averageMin);
        form = { set, leg, bot: { ...bot, averageMin: average, averageMax: average } };
      }
      return form.bot;
    },
  };
}

export function loadBotDefinitions(file: URL) {
  const bots = z.array(botDefinition).parse(JSON.parse(readFileSync(file, "utf8")));
  const definitions = new Map(bots.map((bot) => [bot.id, bot]));
  if (definitions.size !== bots.length) throw new Error("Bot-IDs müssen eindeutig sein.");
  return definitions;
}

const miss: Dart = { segment: 0, multiplier: 0 };
const targetsByScore = new Map<number, Dart>([[0, miss]]);
for (const multiplier of [1, 2, 3] as const) {
  for (let segment = 1; segment <= 20; segment++) {
    const dart = { segment, multiplier };
    const score = dartScore(dart);
    if (!targetsByScore.has(score)) targetsByScore.set(score, dart);
  }
}
targetsByScore.set(25, { segment: 25, multiplier: 1 });
targetsByScore.set(50, { segment: 25, multiplier: 2 });
const scoringTargets = [...targetsByScore.values()].sort((a, b) => dartScore(a) - dartScore(b));

export function chooseBotBullPosition(bot: BotDefinition, random = Math.random): DartPosition {
  const average = (bot.averageMin + bot.averageMax) / 2;
  const spread = 0.48 / (1 + average / 35);
  const radius = Math.min(1.17, spread * Math.sqrt(-2 * Math.log(Math.max(Number.EPSILON, 1 - random()))));
  const angle = 2 * Math.PI * random();
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
}

export function chooseBotDart(
  state: X01State,
  bot: BotDefinition,
  checkout: readonly Dart[],
  random = Math.random
): Dart {
  const player = state.players[state.activePlayerIndex];
  const average = bot.averageMin + random() * (bot.averageMax - bot.averageMin);
  const precision = Math.min(0.8, 0.15 + average / 180);

  if (!player.opened) {
    const segment = Math.max(1, Math.min(20, Math.floor((player.remaining - 2) / 2)));
    return random() < precision ? { segment, multiplier: 2 } : miss;
  }

  if (checkout.length && player.remaining <= Math.max(50, average + 10)) {
    const target = checkout[0];
    const hitChance = target.multiplier === 1 ? Math.min(0.95, precision + 0.35) : precision;
    return random() < hitChance ? target : miss;
  }

  const meanScore = average / 3;
  const spread = Math.min(meanScore, 60 - meanScore);
  const sampledScore = meanScore + (2 * random() - 1) * spread;
  const scoreLimit = player.remaining - (state.config.outMode === "single" ? 1 : 2);
  const desired = Math.min(sampledScore, scoreLimit);
  const higherIndex = scoringTargets.findIndex((dart) => dartScore(dart) >= desired);
  if (higherIndex <= 0) return miss;

  const lower = scoringTargets[higherIndex - 1];
  const higher = scoringTargets[higherIndex];
  const ratio = (desired - dartScore(lower)) / (dartScore(higher) - dartScore(lower));
  return dartScore(higher) <= scoreLimit && random() < ratio ? higher : lower;
}
