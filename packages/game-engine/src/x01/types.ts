export type InMode = "single" | "double" | "master";
export type OutMode = "single" | "double" | "master";

export type Multiplier = 0 | 1 | 2 | 3;

export interface DartPosition {
  // Origin at the bull. The outer double has radius 1, with y pointing down.
  x: number;
  y: number;
}

export interface Dart {
  segment: number;
  multiplier: Multiplier;
  position?: DartPosition;
}

export interface X01Config {
  startScore: number;
  inMode: InMode;
  outMode: OutMode;
  players: string[];
  legsToWinSet: number;
  setsToWinMatch: number;
}

export interface PlayerStatistics {
  dartsThrown: number;
  pointsScored: number;
  first9Darts: number;
  first9Points: number;
  checkoutAttempts: number;
  checkoutsHit: number;
  visits: number;
  highestVisit: number;
  busts: number;
  legsWon: number;
  setsWon: number;
}

export interface PlayerState {
  id: number;
  name: string;
  remaining: number;
  opened: boolean;
  legs: number;
  sets: number;
  legDartsThrown: number;
  statistics: PlayerStatistics;
}

export interface Visit {
  playerId: number;
  startScore: number;
  openedAtStart: boolean;
  darts: Dart[];
  creditedScores: number[];
  total: number;
  bust: boolean;
  checkout: boolean;
  checkoutAttempts: number;
  completed: boolean;
}

export interface X01State {
  config: X01Config;
  players: PlayerState[];
  activePlayerIndex: number;
  legStarterIndex: number;
  currentVisit: Visit;
  history: Visit[];
  leg: number;
  set: number;
  finished: boolean;
  winnerId: number | null;
}

export interface CalculatedStatistics {
  threeDartAverage: number;
  first9Average: number;
  checkoutPercentage: number;
}
