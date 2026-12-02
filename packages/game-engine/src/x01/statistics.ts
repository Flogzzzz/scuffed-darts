import type {
  PlayerStatistics,
  CalculatedStatistics,
} from "./types";

export function createStatistics(): PlayerStatistics {
  return {
    dartsThrown: 0,
    pointsScored: 0,
    first9Darts: 0,
    first9Points: 0,
    checkoutAttempts: 0,
    checkoutsHit: 0,
    visits: 0,
    highestVisit: 0,
    busts: 0,
    legsWon: 0,
    setsWon: 0,
  };
}

export function calculateStatistics(
  stats: PlayerStatistics
): CalculatedStatistics {
  return {
    threeDartAverage:
      stats.dartsThrown > 0
        ? (stats.pointsScored / stats.dartsThrown) * 3
        : 0,

    first9Average:
      stats.first9Darts > 0
        ? (stats.first9Points / stats.first9Darts) * 3
        : 0,

    checkoutPercentage:
      stats.checkoutAttempts > 0
        ? (stats.checkoutsHit / stats.checkoutAttempts) * 100
        : 0,
  };
}