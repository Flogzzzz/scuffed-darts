import type {
  Dart,
  InMode,
  Visit,
  PlayerState,
  X01Config,
  X01State,
} from "./types";

import {
  createStatistics,
  calculateStatistics,
} from "./statistics";

import {
  dartScore,
  isValidDart,
  isValidOut,
  canCheckoutWithOneDart,
  getCheckouts,
} from "./checkout";

type GameAction =
  | { type: "dart"; dart: Dart }
  | { type: "endVisit" };

function canOpen(dart: Dart, mode: InMode): boolean {
  if (dartScore(dart) === 0) return false;

  if (mode === "single") return true;

  if (mode === "double") {
    return dart.multiplier === 2;
  }

  return (
    dart.multiplier === 2 ||
    dart.multiplier === 3
  );
}

function createVisit(player: PlayerState): Visit {
  return {
    playerId: player.id,
    startScore: player.remaining,
    openedAtStart: player.opened,
    darts: [],
    creditedScores: [],
    total: 0,
    bust: false,
    checkout: false,
    checkoutAttempts: 0,
    completed: false,
  };
}

export class X01Engine {
  private state: X01State;
  private readonly config: X01Config;
  private actions: GameAction[] = [];

  constructor(config: X01Config, private readonly firstStarterIndex = 0) {
    if (
      !Number.isSafeInteger(config.startScore) ||
      config.startScore < 2
    ) {
      throw new Error("Invalid start score");
    }

    if (
      config.players.length < 1 ||
      config.players.length > 4 ||
      config.players.some(name => !name.trim())
    ) {
      throw new Error("Invalid players");
    }

    if (
      !Number.isInteger(config.legsToWinSet) ||
      config.legsToWinSet < 1 ||
      !Number.isInteger(config.setsToWinMatch) ||
      config.setsToWinMatch < 1
    ) {
      throw new Error("Invalid match configuration");
    }
    if (!Number.isInteger(firstStarterIndex) || firstStarterIndex < 0 || firstStarterIndex >= config.players.length) {
      throw new Error("Invalid starting player");
    }

    this.config = structuredClone(config);
    this.state = this.createInitialState();
  }

  private createInitialState(): X01State {
    const players: PlayerState[] =
      this.config.players.map((name, index) => ({
        id: index,
        name,
        remaining: this.config.startScore,
        opened: this.config.inMode === "single",
        legs: 0,
        sets: 0,
        legDartsThrown: 0,
        statistics: createStatistics(),
      }));

    return {
      config: structuredClone(this.config),
      players,
      activePlayerIndex: this.firstStarterIndex,
      legStarterIndex: this.firstStarterIndex,
      currentVisit: createVisit(players[this.firstStarterIndex]),
      history: [],
      leg: 1,
      set: 1,
      finished: false,
      winnerId: null,
    };
  }

  public getState(): X01State {
    return structuredClone(this.state);
  }

  private get activePlayer(): PlayerState {
    return this.state.players[
      this.state.activePlayerIndex
    ];
  }

  public throwDart(dart: Dart): X01State {
    if (!isValidDart(dart)) {
      throw new Error("Invalid dart");
    }

    const action: GameAction = {
      type: "dart",
      dart: structuredClone(dart),
    };

    this.applyAction(action);
    this.actions.push(action);

    return this.getState();
  }

  private applyDart(dart: Dart): void {
    if (this.state.finished) {
      throw new Error("Match already finished");
    }

    const player = this.activePlayer;
    const visit = this.state.currentVisit;

    if (visit.completed) {
      throw new Error("End the current visit first");
    }

    visit.darts.push(dart);

    const wasOpened = player.opened;

    if (!player.opened) {
      player.opened = canOpen(
        dart,
        this.config.inMode
      );
    }

    if (
      (wasOpened || player.opened) &&
      canCheckoutWithOneDart(
        player.remaining,
        this.config.outMode
      )
    ) {
      visit.checkoutAttempts++;
    }

    const score = player.opened
      ? dartScore(dart)
      : 0;

    visit.creditedScores.push(score);

    const nextScore = player.remaining - score;

    const invalidCheckout =
      nextScore === 0 &&
      !isValidOut(dart, this.config.outMode);

    const impossibleFinish =
      nextScore === 1 &&
      this.config.outMode !== "single";

    if (
      nextScore < 0 ||
      invalidCheckout ||
      impossibleFinish
    ) {
      visit.bust = true;
      visit.total = 0;
      visit.completed = true;

      player.remaining = visit.startScore;
      player.opened = visit.openedAtStart;

      return;
    }

    player.remaining = nextScore;
    visit.total += score;

    if (nextScore === 0) {
      visit.checkout = true;
      visit.completed = true;
      return;
    }

    if (visit.darts.length === 3) {
      visit.completed = true;
    }
  }

  public endVisit(): X01State {
    const action: GameAction = {
      type: "endVisit",
    };

    this.applyAction(action);
    this.actions.push(action);

    return this.getState();
  }

  private applyEndVisit(): void {
    if (this.state.finished) {
      throw new Error("Match already finished");
    }

    const player = this.activePlayer;
    const visit = this.state.currentVisit;

    if (visit.darts.length === 0) {
      throw new Error("No darts in current visit");
    }

    visit.completed = true;

    this.updateStatistics(player, visit);

    this.state.history.push(
      structuredClone(visit)
    );

    if (visit.checkout) {
      this.winLeg(player);
    } else {
      this.nextPlayer();
    }
  }

  private updateStatistics(
    player: PlayerState,
    visit: Visit
  ): void {
    const stats = player.statistics;
    const dartCount = visit.darts.length;

    stats.dartsThrown += dartCount;
    stats.pointsScored += visit.total;
    stats.visits++;
    stats.checkoutAttempts += visit.checkoutAttempts;

    stats.highestVisit = Math.max(
      stats.highestVisit,
      visit.total
    );

    if (visit.bust) {
      stats.busts++;
    }

    if (visit.checkout) {
      stats.checkoutsHit++;
    }

    const first9Remaining = Math.max(
      0,
      9 - player.legDartsThrown
    );

    const first9Count = Math.min(
      first9Remaining,
      dartCount
    );

    stats.first9Darts += first9Count;

    if (!visit.bust) {
      stats.first9Points += visit.creditedScores
        .slice(0, first9Count)
        .reduce((sum, score) => sum + score, 0);
    }

    player.legDartsThrown += dartCount;
  }

  private nextPlayer(): void {
    this.state.activePlayerIndex =
      (this.state.activePlayerIndex + 1) %
      this.state.players.length;

    this.state.currentVisit = createVisit(
      this.activePlayer
    );
  }

  private winLeg(player: PlayerState): void {
    player.legs++;
    player.statistics.legsWon++;

    if (player.legs >= this.config.legsToWinSet) {
      player.sets++;
      player.statistics.setsWon++;

      if (player.sets >= this.config.setsToWinMatch) {
        this.state.finished = true;
        this.state.winnerId = player.id;
        return;
      }

      this.state.set++;
      this.state.leg = 1;

      for (const p of this.state.players) {
        p.legs = 0;
      }
    } else {
      this.state.leg++;
    }

    this.startNextLeg();
  }

  private startNextLeg(): void {
    this.state.legStarterIndex =
      (this.state.legStarterIndex + 1) %
      this.state.players.length;

    this.state.activePlayerIndex =
      this.state.legStarterIndex;

    for (const player of this.state.players) {
      player.remaining = this.config.startScore;
      player.opened = this.config.inMode === "single";
      player.legDartsThrown = 0;
    }

    this.state.currentVisit = createVisit(
      this.activePlayer
    );
  }

  private applyAction(action: GameAction): void {
    if (action.type === "dart") {
      this.applyDart(action.dart);
    } else {
      this.applyEndVisit();
    }
  }

  private replay(actions: GameAction[], correctedCurrentAction?: number): void {
    const previousState = this.state;

    this.state = this.createInitialState();

    try {
      for (let index = 0; index < actions.length; index++) {
        const action = actions[index];
        if (
          correctedCurrentAction !== undefined &&
          index > correctedCurrentAction &&
          action.type === "dart" &&
          this.state.currentVisit.completed
        ) {
          actions = actions.slice(0, index);
          break;
        }
        this.applyAction(action);
      }
    } catch (error) {
      this.state = previousState;
      throw error;
    }

    this.actions = structuredClone(actions);
  }

  public transaction(action: () => X01State): X01State {
    const previousState = this.getState();
    const previousActions = this.actions.slice();

    try {
      return action();
    } catch (error) {
      this.state = previousState;
      this.actions = previousActions;
      throw error;
    }
  }

  public undo(): X01State {
    if (this.actions.length === 0) {
      return this.getState();
    }

    this.replay(this.actions.slice(0, -1));

    return this.getState();
  }

  public correctDart(
    dartIndex: number,
    replacement: Dart
  ): X01State {
    if (!isValidDart(replacement)) {
      throw new Error("Invalid replacement dart");
    }

    const actions = structuredClone(this.actions);

    let currentIndex = 0;

    for (let i = 0; i < actions.length; i++) {
      if (actions[i].type !== "dart") continue;

      if (currentIndex === dartIndex) {
        actions[i] = {
          type: "dart",
          dart: structuredClone(replacement),
        };

        const currentVisitStart = actions.length - this.state.currentVisit.darts.length;
        this.replay(actions, !this.state.finished && i >= currentVisitStart ? i : undefined);

        return this.getState();
      }

      currentIndex++;
    }

    throw new Error("Dart not found");
  }

  public getStatistics(playerId: number) {
    const player = this.state.players.find(
      p => p.id === playerId
    );

    if (!player) {
      throw new Error("Player not found");
    }

    return {
      ...player.statistics,
      ...calculateStatistics(player.statistics),
    };
  }

  public getCheckoutRecommendations() {
    if (
      this.state.finished ||
      this.state.currentVisit.completed ||
      !this.activePlayer.opened
    ) {
      return [];
    }

    const dartsLeft =
      3 - this.state.currentVisit.darts.length;

    return getCheckouts(
      this.activePlayer.remaining,
      dartsLeft,
      this.config.outMode
    );
  }
}
