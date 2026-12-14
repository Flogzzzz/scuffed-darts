export interface CareerBot {
  id: string;
  name: string;
  averageMin: number;
  averageMax: number;
}

export const events = [
  { id: "club", name: "Club Open", legs: 1, stakes: 1, description: "Kurze Matches gegen das Einsteigerfeld." },
  { id: "regional", name: "Regional Cup", legs: 2, stakes: 2, description: "Längere Matches gegen ein stärkeres Feld." },
  { id: "masters", name: "Masters Open", legs: 3, stakes: 3, description: "Das stärkste Feld spielt um die meisten Ranglistenpunkte." },
  { id: "final", name: "Saisonfinale", legs: 3, stakes: 0, description: "Die besten acht spielen um den Saisontitel." },
] as const;

export type CareerEventId = typeof events[number]["id"];
type Entrant = { id: string; name: string; botId: string; average: number };
type Pairing = { first: string; second: string; winner?: string };
type Tournament = { id: CareerEventId; rounds: Pairing[][]; matchId?: string };
export interface Season {
  profileId: string;
  roster: Entrant[];
  points: Record<string, number>;
  played: CareerEventId[];
  tournament?: Tournament;
  results: { event: CareerEventId; champion: string; playerPoints: number }[];
}

const firstNames = ["Lea", "Mara", "Robin", "Kim", "Sam", "Nico", "Liv", "Noah", "Jules", "Toni", "Ari", "Elin"];
const lastNames = ["Keller", "Voss", "Blake", "Reed", "Meyer", "Graf", "Cole", "Rossi", "Shaw", "Nash", "Wells", "Brandt"];
const storageKey = "scuffed-darts.career.v1";

export function readSeasons(): Record<string, Season> {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? "null") ?? {};
  } catch {
    return {};
  }
}

export function saveSeasons(seasons: Record<string, Season>) {
  localStorage.setItem(storageKey, JSON.stringify(seasons));
}

function shuffle<T>(items: T[], random: () => number) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

export function createSeason(profileId: string, bots: CareerBot[], random = Math.random): Season {
  if (!bots.length) throw new Error("Für die Karriere braucht es mindestens einen verfügbaren Bot.");
  const levels = [...bots].sort((a, b) => (a.averageMin + a.averageMax) - (b.averageMin + b.averageMax));
  const surnames = shuffle(lastNames, random);
  const roster = firstNames.map((name, index) => {
    const bot = levels[Math.floor(index * levels.length / firstNames.length)];
    return { id: `opponent-${index}`, name: `${name} ${surnames[index]}`, botId: bot.id, average: (bot.averageMin + bot.averageMax) / 2 };
  });
  return { profileId, roster, points: {}, played: [], results: [] };
}

export function standings(season: Season) {
  return [season.profileId, ...season.roster.map(({ id }) => id)]
    .map((id) => ({ id, points: season.points[id] ?? 0 }))
    .sort((a, b) => b.points - a.points || Number(a.id === season.profileId) - Number(b.id === season.profileId) || a.id.localeCompare(b.id));
}

function pair(ids: string[]): Pairing[] {
  return ids.filter((_, index) => index % 2 === 0).map((first, index) => ({ first, second: ids[index * 2 + 1] }));
}

export function eventConfig(id: CareerEventId) {
  return events.find((event) => event.id === id)!;
}

export function canEnter(season: Season, id: CareerEventId) {
  if (season.tournament || season.played.includes(id)) return false;
  return id !== "final" || (season.played.length === 3 && standings(season).slice(0, 8).some((entry) => entry.id === season.profileId));
}

export function enterEvent(season: Season, id: CareerEventId, random = Math.random): Season {
  if (!canEnter(season, id)) return season;
  const rosterStart = { club: 0, regional: 2, masters: 5 };
  const entries = id === "final"
    ? standings(season).slice(0, 8).map((entry) => entry.id)
    : [season.profileId, ...season.roster.slice(rosterStart[id], rosterStart[id] + 7).map((entry) => entry.id)];
  return { ...season, tournament: { id, rounds: [pair(shuffle(entries, random))] } };
}

export function nextOpponent(season: Season) {
  const round = season.tournament?.rounds.at(-1);
  const match = round?.find(({ first, second, winner }) => !winner && (first === season.profileId || second === season.profileId));
  return season.roster.find(({ id }) => id === (match?.first === season.profileId ? match.second : match?.first));
}

function matchRandom(matchId: string) {
  let seed = 0;
  for (const character of matchId) seed = Math.imul(seed, 31) + character.charCodeAt(0);
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function recordResult(season: Season, matchId: string, won: boolean, random = matchRandom(matchId)): Season {
  const active = season.tournament;
  if (!active || active.matchId !== matchId || !nextOpponent(season)) return season;
  const rounds = active.rounds.slice(0, -1);
  let round = active.rounds.at(-1)!;
  const { stakes } = eventConfig(active.id);
  const points = { ...season.points };
  const strength = (id: string) => season.roster.find((entry) => entry.id === id)?.average ?? 0;
  const award = (id: string, value: number) => { points[id] = (points[id] ?? 0) + value * stakes; };
  while (true) {
    round = round.map((match) => {
      const { first, second } = match;
      const isPlayer = first === season.profileId || second === season.profileId;
      const firstWins = isPlayer ? (first === season.profileId) === won
        : random() < strength(first) / (strength(first) + strength(second) || 1);
      const winner = firstWins ? first : second;
      award(firstWins ? second : first, 2 ** rounds.length);
      return { ...match, winner };
    });
    rounds.push(round);
    const winners = round.map((match) => match.winner!);
    if (winners.length === 1) {
      award(winners[0], 8);
      return { ...season, points, tournament: undefined, played: [...season.played, active.id],
        results: [...season.results, { event: active.id, champion: winners[0], playerPoints: (points[season.profileId] ?? 0) - (season.points[season.profileId] ?? 0) }] };
    }
    const next = pair(winners);
    if (winners.includes(season.profileId)) return { ...season, points, tournament: { id: active.id, rounds: [...rounds, next] } };
    round = next;
  }
}
