interface ScoredVisit {
  playerId: number;
  total: number;
  checkout: boolean;
  bust?: boolean;
}

interface CallerMatch {
  bullOff?: { winnerIndex: number | null };
  matchId?: string;
  players: { id: number; name: string; remaining: number }[];
  activePlayerIndex: number;
  checkouts?: readonly unknown[];
  config: { legsToWinSet?: number; setsToWinMatch?: number };
  finished: boolean;
  currentVisit: ScoredVisit & { darts: unknown[]; completed: boolean };
  history: ScoredVisit[];
}

type Call =
  | { type: "score"; score: number; bust: boolean }
  | { type: "shot"; leg: number; result: "leg" | "set" | "match"; player?: string; slot?: number }
  | { type: "require"; player: string; slot: number; remaining: number }
  | { type: "opening"; leg: number; player: string; slot: number };

export function callerEvents(previous: CallerMatch | null, current: CallerMatch): Call[] {
  if (!current.matchId || !current.players.length) return [];
  const currentMatch = previous?.matchId === current.matchId;
  const firstNewVisit = currentMatch ? previous.history.length : current.history.length;
  if (!currentMatch && (current.history.length || current.currentVisit.darts.length)) return [];

  const events: Call[] = [];
  let leg = 1;
  let starter = current.bullOff?.winnerIndex ?? 0;
  const legs = new Map<number, number>();
  const sets = new Map<number, number>();
  const opening = (): Call => ({ type: "opening", leg, player: current.players[starter].name, slot: starter + 1 });
  if (!currentMatch) events.push(opening());
  const previouslyAnnounced = currentMatch && !previous.finished && previous.currentVisit.completed
    ? previous.currentVisit : null;
  function sameVisit(visit: ScoredVisit) {
    return previouslyAnnounced?.playerId === visit.playerId && previouslyAnnounced.total === visit.total &&
      previouslyAnnounced.checkout === visit.checkout && previouslyAnnounced.bust === visit.bust;
  }
  const pending = current.currentVisit;
  if (currentMatch && firstNewVisit >= current.history.length &&
    (current.finished || !pending.completed || sameVisit(pending))) return [];

  function checkoutResult(playerId: number) {
    const playerLegs = (legs.get(playerId) ?? 0) + 1;
    const wonSet = playerLegs >= (current.config.legsToWinSet ?? 1);
    const playerSets = (sets.get(playerId) ?? 0) + Number(wonSet);
    const wonMatch = wonSet && playerSets >= (current.config.setsToWinMatch ?? 1);
    return { playerLegs, playerSets, wonSet, wonMatch };
  }

  function shot(playerId: number, wonSet: boolean, wonMatch: boolean): Call {
    const index = current.players.findIndex((player) => player.id === playerId);
    return { type: "shot", leg, result: wonMatch ? "match" : wonSet ? "set" : "leg",
      player: current.players[index]?.name, slot: index + 1 };
  }

  current.history.forEach((visit, index) => {
    const isNew = index >= firstNewVisit;
    const needsCall = isNew && !(index === firstNewVisit && sameVisit(visit));
    if (!visit.checkout) {
      if (needsCall) events.push({ type: "score", score: visit.total, bust: Boolean(visit.bust) });
      return;
    }

    const { playerLegs, playerSets, wonSet, wonMatch } = checkoutResult(visit.playerId);
    if (needsCall) events.push(shot(visit.playerId, wonSet, wonMatch));
    if (wonMatch) return;

    if (wonSet) {
      sets.set(visit.playerId, playerSets);
      legs.clear();
      leg = 1;
    } else {
      legs.set(visit.playerId, playerLegs);
      leg++;
    }
    starter = (starter + 1) % current.players.length;
    if (isNew) events.push(opening());
  });

  if (currentMatch && !current.finished && pending.completed &&
    (firstNewVisit !== current.history.length || !sameVisit(pending))) {
    if (pending.checkout) {
      const { wonSet, wonMatch } = checkoutResult(pending.playerId);
      events.push(shot(pending.playerId, wonSet, wonMatch));
    } else {
      events.push({ type: "score", score: pending.total, bust: Boolean(pending.bust) });
    }
  }
  if ((!currentMatch || current.history.length > firstNewVisit) &&
    !current.finished && !pending.completed && pending.darts.length === 0 && current.checkouts?.length) {
    const active = current.players[current.activePlayerIndex];
    if (active) events.push({ type: "require", player: active.name, slot: current.activePlayerIndex + 1, remaining: active.remaining });
  }
  return events;
}

export const callerPhrases = {
  "game-on": "Game on",
  "game-shot": "Game shot",
  "game-shot-match": "Game shot and the match",
  "game-shot-first-leg": "Game shot and the first leg",
  "game-shot-set": "Game shot and the set",
  "game-shot-and-the": "Game shot and the",
  "leg": "Leg",
  "leg-its": "Leg, it’s",
  "throw-first": "to throw first",
  "to-throw": "to throw",
  "to-bull": "to throw for bull",
  "you-require": "you require",
  "next-target": "Next target",
  "bull": "Bull",
  "wins": "wins",
  "bust": "Bust",
} as const;

export type CallerPhrase = keyof typeof callerPhrases;

export interface CallerCue {
  keys: string[];
  text: string;
  parts?: CallerCue[];
}

export function ordinalText(number: number) {
  const suffix = { one: "st", two: "nd", few: "rd", other: "th" };
  const rank = new Intl.PluralRules("en", { type: "ordinal" }).select(number);
  return `${number}${suffix[rank as keyof typeof suffix] ?? "th"}`;
}

export function playerCallerKey(name: string) {
  return `name:${name.trim().normalize("NFC").toLowerCase()}`;
}

export function scoreText(score: number) {
  return score === 0 ? "No score" : String(score);
}

function phrase(key: CallerPhrase): CallerCue {
  return { keys: [key], text: callerPhrases[key] };
}

function ordinal(leg: number): CallerCue {
  return { keys: [`ordinal:${leg}`], text: ordinalText(leg) };
}

function playerCue(player: string, slot: number): CallerCue {
  return { keys: [playerCallerKey(player), `player:${slot}`], text: player };
}

export type CallerActivity =
  | { mode: "bull-off"; id: string; player: string; slot: number; visit: number }
  | { mode: "checkout"; id: string; target: number; visit: number; completed: boolean; score: number; checkout: boolean; bust: boolean }
  | { mode: "around"; id: string; target: number | "bull" | null; finished: boolean }
  | { mode: "cricket"; id: string; player: string; slot: number; visit: number; completed: boolean; score: number; finished: boolean };

export function activityCues(previous: CallerActivity | null, current: CallerActivity): CallerCue[] {
  const fresh = previous?.mode !== current.mode || previous.id !== current.id;
  if (current.mode === "bull-off") {
    if (fresh || previous.mode !== "bull-off" || previous.visit !== current.visit) {
      return [playerCue(current.player, current.slot), phrase("to-bull")];
    }
  } else if (current.mode === "checkout") {
    if (fresh) return [phrase("next-target"), { keys: [`score:${current.target}`], text: String(current.target) }];
    if (previous.mode === "checkout" && current.completed &&
      (previous.visit !== current.visit || !previous.completed || previous.checkout !== current.checkout ||
        previous.bust !== current.bust || previous.score !== current.score)) {
      return current.checkout ? [phrase("game-shot")] : callCues({ type: "score", score: current.score, bust: current.bust });
    }
  } else if (current.mode === "around") {
    if (current.finished) return !fresh && previous.mode === "around" && !previous.finished ? [phrase("game-shot")] : [];
    if (current.target !== null && (fresh || previous.mode !== "around" || previous.target !== current.target)) {
      return [
        phrase("next-target"),
        current.target === "bull" ? phrase("bull") : { keys: [`score:${current.target}`], text: String(current.target) },
      ];
    }
  } else {
    if (current.finished) return !fresh && previous.mode === "cricket" && !previous.finished
      ? [playerCue(current.player, current.slot), phrase("wins")] : [];
    if (fresh || previous.mode !== "cricket" || current.visit !== previous.visit) {
      return [playerCue(current.player, current.slot), phrase(fresh ? "game-on" : "to-throw")];
    }
    if (current.completed && (!previous.completed || previous.score !== current.score)) {
      return callCues({ type: "score", score: current.score, bust: false });
    }
  }
  return [];
}

export function callCues(event: Call): CallerCue[] {
  if (event.type === "score") {
    return [{
      keys: event.bust ? ["bust", "score:0"] : [`score:${event.score}`],
      text: event.bust ? "Bust" : scoreText(event.score),
    }];
  }
  if (event.type === "opening") {
    return [
      ordinal(event.leg),
      phrase("leg-its"),
      playerCue(event.player, event.slot),
      { ...phrase("throw-first"), text: "to throw first." },
      { ...phrase("game-on"), text: "Game on." },
    ];
  }
  if (event.type === "require") {
    return [
      { ...playerCue(event.player, event.slot), text: `${event.player},` },
      phrase("you-require"),
      { keys: [`score:${event.remaining}`], text: `${event.remaining}.` },
    ];
  }
  if (event.result === "match" || event.result === "set") {
    const cue = phrase(event.result === "match" ? "game-shot-match" : "game-shot-set");
    const announcement = { ...cue, text: event.result === "match" ? "Game shot, and the match," : cue.text,
      parts: [phrase("game-shot"), { keys: [], text: `and the ${event.result}${event.result === "match" ? "," : ""}` }] };
    return event.result === "match" && event.player && event.slot
      ? [announcement, playerCue(event.player, event.slot)]
      : [announcement];
  }
  return [{
    keys: event.leg === 1 ? ["game-shot-first-leg"] : [],
    text: `Game shot and the ${ordinalText(event.leg)} leg`,
    parts: [phrase("game-shot-and-the"), ordinal(event.leg), phrase("leg")],
  }];
}
