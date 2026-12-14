export interface CareerBot {
  id: string;
  name: string;
  averageMin: number;
  averageMax: number;
}

export const careerRoundName: Record<number, string> = { 4: "Viertelfinale", 2: "Halbfinale", 1: "Finale" };

type Payout = readonly [number, number, number, number];
interface CareerEvent {
  id: string;
  name: string;
  legs: number;
  field: number;
  qualifyingRank?: number;
  payout: Payout;
}

const floorPrize = [0, 250, 500, 1000] as const;
const floor = (number: number, legs: number): CareerEvent => ({
  id: `floor-${number}`, name: `Floor Open ${number}`, legs, field: 8, payout: floorPrize,
});

export const events: readonly CareerEvent[] = [
  floor(1, 1), floor(2, 1), floor(3, 2),
  { id: "spring", name: "Spring Masters", legs: 2, field: 8, qualifyingRank: 8, payout: [500, 1000, 2500, 5000] },
  floor(4, 2), floor(5, 2),
  { id: "matchplay", name: "Summer Matchplay", legs: 3, field: 8, qualifyingRank: 8, payout: [750, 1500, 3500, 7000] },
  floor(6, 2),
  { id: "grand-slam", name: "Grand Slam", legs: 3, field: 8, qualifyingRank: 8, payout: [1000, 2250, 5000, 10000] },
  { id: "championship", name: "World Championship", legs: 4, field: 4, qualifyingRank: 4, payout: [0, 4000, 8000, 16000] },
];

type Entrant = { id: string; name: string; botId: string; averageMin: number; averageMax: number };
export type Pairing = { first: string; second: string; winner?: string };
type Tournament = { id: string; rounds: Pairing[][]; matchId?: string };
export interface CareerResult {
  event: string;
  champion: string;
  prize: number;
  rounds?: Pairing[][];
  status: "played" | "skipped" | "unqualified";
}
interface PastSeason {
  number: number;
  maxAverage: number;
  rank: number;
  prize: number;
  statistics?: CareerStatistics;
  results: CareerResult[];
}
export interface CareerScoring {
  dartsThrown: number;
  pointsScored: number;
}

type CareerStatistics = Record<string, { played?: CareerScoring; simulated?: CareerScoring }>;

export interface Season {
  profileId: string;
  number: number;
  maxAverage: number;
  roster: Entrant[];
  earnings: Record<string, number>;
  statistics?: CareerStatistics;
  tournament?: Tournament;
  results: CareerResult[];
  history: PastSeason[];
}

const playerNames = [
  "Ross Smith", "Ryan Searle", "Wessel Nijman", "Danny Noppert", "Martin Schindler",
  "James Wade", "Josh Rock", "Stephen Bunting", "Nathan Aspinall", "Jonny Clayton",
  "Gian van Veen", "Gerwyn Price", "Michael van Gerwen", "Luke Humphries", "Luke Littler",
];
const storageKey = "scuffed-darts.career.v2";
export const defaultMaxAverage = 40;
export const averageOptions = [25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90];

export function readSeasons(): Record<string, Season> {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? "null") ?? {};
  } catch {
    return {};
  }
}

export function readPreviousCareer(profileId: string): { event: string; champion: string }[] {
  try {
    const previous = JSON.parse(localStorage.getItem("scuffed-darts.career.v1") ?? "null")?.[profileId];
    if (!Array.isArray(previous?.results) || !Array.isArray(previous?.roster)) return [];
    const names: Record<string, string> = { club: "Club Open", regional: "Regional Cup", masters: "Masters Open", final: "Saisonfinale" };
    return previous.results.flatMap(({ event, champion }: { event: string; champion: string }) =>
      names[event] ? [{ event: names[event], champion: champion === profileId ? "Du"
        : previous.roster.find((entry: { id: string }) => entry.id === champion)?.name ?? "Unbekannt" }] : []);
  } catch {
    return [];
  }
}

export function saveSeasons(seasons: Record<string, Season>) {
  localStorage.setItem(storageKey, JSON.stringify(seasons));
}

function shuffle<T>(items: readonly T[], random: () => number) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

export function createSeason(profileId: string, bots: CareerBot[], maxAverage: number, previous?: Season): Season {
  if (!bots.length || !averageOptions.includes(maxAverage)) throw new Error("Wähle eine gültige Gegnerstärke.");
  if (previous && (previous.profileId !== profileId || nextEvent(previous) || previous.tournament)) return previous;
  const roster = playerNames.map((name, index) => {
    const averageMax = Math.round(maxAverage * (0.65 + 0.35 * index / (playerNames.length - 1)));
    const averageMin = Math.max(1, averageMax - 6);
    const bot = bots.find(({ averageMax: maximum }) => maximum >= averageMax) ?? bots.at(-1)!;
    return { id: `pdc-${index}`, name, botId: bot.id, averageMin, averageMax };
  });
  const history = previous ? [...previous.history, {
    number: previous.number, maxAverage: previous.maxAverage, rank: rankOfPlayer(previous),
    prize: previous.earnings[profileId] ?? 0, statistics: previous.statistics, results: previous.results,
  }] : [];
  return { profileId, number: history.length + 1, maxAverage, roster, earnings: {}, results: [], history };
}

export function standings(season: Season) {
  return [season.profileId, ...season.roster.map(({ id }) => id)]
    .map((id) => ({ id, prize: season.earnings[id] ?? 0 }))
    .sort((a, b) => b.prize - a.prize || Number(a.id === season.profileId) - Number(b.id === season.profileId) || a.id.localeCompare(b.id));
}

export function rankOfPlayer(season: Season) {
  return standings(season).findIndex(({ id }) => id === season.profileId) + 1;
}

function pair(ids: string[]): Pairing[] {
  return Array.from({ length: ids.length / 2 }, (_, index) => ({ first: ids[index * 2], second: ids[index * 2 + 1] }));
}

export function eventConfig(id: string) {
  return events.find((event) => event.id === id)!;
}

export function nextEvent(season: Season) {
  return events[season.results.length];
}

export function qualifies(season: Season, event: CareerEvent) {
  return event.qualifyingRank === undefined || rankOfPlayer(season) <= event.qualifyingRank;
}

function draw(season: Season, event: CareerEvent, includePlayer: boolean, random: () => number) {
  if (event.qualifyingRank !== undefined) {
    return standings(season).filter(({ id }) => includePlayer || id !== season.profileId).slice(0, event.field).map(({ id }) => id);
  }
  const roster = shuffle(season.roster.map(({ id }) => id), random);
  return includePlayer ? [season.profileId, ...roster.slice(0, event.field - 1)] : roster.slice(0, event.field);
}

export function enterEvent(season: Season, random = Math.random): Season {
  const event = nextEvent(season);
  if (!event || season.tournament || !qualifies(season, event)) return season;
  return { ...season, tournament: { id: event.id, rounds: [pair(shuffle(draw(season, event, true, random), random))] } };
}

export function nextOpponent(season: Season) {
  const match = season.tournament?.rounds.at(-1)?.find(({ first, second, winner }) =>
    !winner && (first === season.profileId || second === season.profileId));
  if (!match) return undefined;
  return season.roster.find(({ id }) => id === (match.first === season.profileId ? match.second : match.first));
}

function matchRandom(matchId: string) {
  let seed = 0;
  for (const character of matchId) seed = Math.imul(seed, 31) + character.charCodeAt(0);
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function careerAverage(stats?: CareerScoring) {
  return stats?.dartsThrown ? stats.pointsScored * 3 / stats.dartsThrown : undefined;
}

function resolve(season: Season, tournament: Tournament, status: CareerResult["status"], won: boolean,
  random: () => number, played?: readonly CareerScoring[]): Season {
  const rounds = tournament.rounds.slice(0, -1);
  let round = tournament.rounds.at(-1)!;
  const { payout, legs } = eventConfig(tournament.id);
  const earnings = { ...season.earnings };
  const statistics = { ...season.statistics };
  const addScoring = (id: string, kind: "played" | "simulated", scoring: CareerScoring) => {
    const current = statistics[id]?.[kind];
    statistics[id] = { ...statistics[id], [kind]: {
      dartsThrown: (current?.dartsThrown ?? 0) + scoring.dartsThrown,
      pointsScored: (current?.pointsScored ?? 0) + scoring.pointsScored,
    } };
  };
  const legAverage = (target: number) => Math.max(5, target * (0.8 + random() * 0.4));
  const simulate = (first: string, second: string) => {
    const [left, right] = [first, second].map((id) => season.roster.find((entry) => entry.id === id)!);
    const form = (player: Entrant) => player.averageMin + random() * (player.averageMax - player.averageMin);
    let firstLegs = 0;
    let secondLegs = 0;
    while (firstLegs < legs && secondLegs < legs) {
      const a = form(left);
      const b = form(right);
      const leftWins = random() < a / (a + b);
      const checkoutDarts = Math.max(9, Math.ceil(1503 / legAverage(leftWins ? a : b)));
      const otherDarts = Math.floor((checkoutDarts - 1) / 3) * 3;
      const otherPoints = Math.min(499, Math.round(otherDarts * legAverage(leftWins ? b : a) / 3));
      addScoring(leftWins ? first : second, "simulated", { dartsThrown: checkoutDarts, pointsScored: 501 });
      addScoring(leftWins ? second : first, "simulated", { dartsThrown: otherDarts, pointsScored: otherPoints });
      if (leftWins) firstLegs++;
      else secondLegs++;
    }
    return firstLegs === legs;
  };
  const award = (id: string, prize: number) => { earnings[id] = (earnings[id] ?? 0) + prize; };
  const previousPrize = season.earnings[season.profileId] ?? 0;
  while (true) {
    const completed = round.map(({ first, second }) => {
      const isPlayer = first === season.profileId || second === season.profileId;
      if (isPlayer && played?.length === 2) {
        addScoring(season.profileId, "played", played[0]);
        addScoring(first === season.profileId ? second : first, "played", played[1]);
      }
      const firstWins = isPlayer ? (first === season.profileId) === won : simulate(first, second);
      award(firstWins ? second : first, payout[3 - Math.log2(round.length * 2)]);
      return { first, second, winner: firstWins ? first : second };
    });
    rounds.push(completed);
    const winners = completed.map((match) => match.winner);
    if (winners.length === 1) {
      award(winners[0], payout[3]);
      return { ...season, earnings, statistics, tournament: undefined, results: [...season.results, {
        event: tournament.id, champion: winners[0], rounds, prize: (earnings[season.profileId] ?? 0) - previousPrize, status,
      }] };
    }
    const next = pair(winners);
    if (winners.includes(season.profileId)) {
      return { ...season, earnings, statistics, tournament: { id: tournament.id, rounds: [...rounds, next] } };
    }
    round = next;
  }
}

export function recordResult(season: Season, matchId: string, won: boolean, random = matchRandom(matchId), played?: readonly CareerScoring[]): Season {
  const active = season.tournament;
  if (!active || active.matchId !== matchId || !nextOpponent(season)) return season;
  return resolve(season, active, "played", won, random, played);
}

export function skipEvent(season: Season, random = Math.random): Season {
  const event = nextEvent(season);
  if (!event || season.tournament) return season;
  const status = qualifies(season, event) ? "skipped" : "unqualified";
  const entries = shuffle(draw(season, event, false, random), random);
  return resolve(season, { id: event.id, rounds: [pair(entries)] }, status, false, random);
}
