import { useEffect, useRef, useState } from "react";
import { DartCorrectionEditor } from "./DartCorrectionEditor";
import { DartCorrectionContext, type RenderCorrectionBoard } from "./dart-correction-context";
import { DartFields } from "./DartFields";
import { VisitDartboard } from "./VisitDartboard";
import { BullOffView, type BullOffState, type BullThrowCorrection } from "./BullOffView";
import { LiveMatchStatistics } from "./LiveMatchStatistics";
import { ScoreCelebration } from "./ScoreCelebration";
import { BoardControls } from "./BoardControls";
import { IconButton } from "./IconButton";
import { AroundTheCock, type AroundMode, type AroundState } from "./AroundTheCock";
import { Cricket, type CricketState } from "./Cricket";
import { PlayerTrainingStatistics } from "./PlayerTrainingStatistics";
import { PlayerStatistics } from "./PlayerStatistics";
import { PlayerStatsBanner, type LocalPlayer } from "./PlayerStatsBanner";
import { ThemeSettings } from "./ThemeSettings";
import { useCaller } from "./useCaller";
import { usePlayFeedback } from "./usePlayFeedback";
import type { CallerActivity } from "./caller-events";
import { Training121, type Training121State } from "./Training121";
import { RandomCheckout, type RandomCheckoutResult, type RandomCheckoutState } from "./RandomCheckout";
import { dartName, type DartHit as Dart } from "./dartboard";
import { MatchSummary, scoringRates, type MatchStatistics } from "./MatchSummary";
import { Career } from "./Career";
import { createSeason, enterEvent, eventConfig, nextOpponent, readSeasons, recordResult, saveSeasons, skipEvent, type Season } from "./career-season";
import "./App.css";

const mainProfileKey = "scuffed-darts.main-profile";
const matchLengths = Array.from({ length: 21 }, (_, index) => index + 1);

interface Player {
  id: number;
  name: string;
  remaining: number;
  legs: number;
  sets: number;
  statistics: MatchStatistics;
}

interface GameState {
  training?: Training121State;
  randomCheckout?: RandomCheckoutState;
  matchId?: string;
  manualDartInVisit?: boolean;
  bullOff?: BullOffState;
  botPlayerIds?: number[];
  checkouts?: Dart[][];
  config: {
    startScore: number;
    inMode: string;
    outMode: string;
    legsToWinSet: number;
    setsToWinMatch: number;
  };
  players: Player[];
  activePlayerIndex: number;
  currentVisit: {
    playerId: number;
    darts: Dart[];
    total: number;
    bust: boolean;
    checkout: boolean;
    completed: boolean;
  };
  leg: number;
  set: number;
  finished: boolean;
  winnerId: number | null;
  history: { playerId: number; total: number; checkout: boolean; bust: boolean; darts: Dart[] }[];
}

interface DartCorrection {
  matchId: string;
  visitIndex: number;
  dartIndex: number;
  expectedDart: Dart | null;
}

interface BotProfile {
  id: string;
  name: string;
  averageMin: number;
  averageMax: number;
}

interface BoardUpdate {
  connected: boolean;
  status: string;
  control: "preparing" | "starting" | "resetting" | "stopping" | "stopped" | "waiting" | "error" | null;
}

const boardControlLabels: Record<NonNullable<BoardUpdate["control"]>, string> = {
  preparing: "Autodarts wird vorbereitet",
  starting: "Autodarts startet",
  resetting: "Board-Reset läuft",
  stopping: "Autodarts stoppt",
  stopped: "Autodarts gestoppt",
  waiting: "Warte auf leeres Board",
  error: "Board-Start oder Reset fehlgeschlagen",
};

type Screen = "menu" | "x01" | "cricket" | "players" | "statistics" | "training" | "121" | "around" | "random-checkout" | "career" | "career-match";

function App() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [statisticsPlayer, setStatisticsPlayer] = useState<string | null>(null);
  const [statisticsMode, setStatisticsMode] = useState<"x01" | "training">("x01");
  const [around, setAround] = useState<AroundState | null>(null);
  const [cricket, setCricket] = useState<CricketState | null>(null);
  const [alternateManualDart, setAlternateManualDart] = useState(false);
  const [randomCheckoutResult, setRandomCheckoutResult] = useState<RandomCheckoutResult | null>(null);
  const [game, setGame] = useState<GameState | null>(null);
  const gamePollVersion = useRef(0);
  const [stoppingGame, setStoppingGame] = useState(false);
  const [stopGameError, setStopGameError] = useState("");
  const [board, setBoard] = useState<BoardUpdate | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [apiConnected, setApiConnected] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [error, setError] = useState("");
  const [checkoutSelection, setCheckoutSelection] = useState({ key: "", index: 0 });
  const [dartCorrection, setDartCorrection] = useState<DartCorrection | null>(null);
  const [correctionError, setCorrectionError] = useState("");
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [endingManualVisit, setEndingManualVisit] = useState(false);
  const [manualVisitError, setManualVisitError] = useState("");
  const [localPlayers, setLocalPlayers] = useState<LocalPlayer[]>([]);
  const [profilesLoaded, setProfilesLoaded] = useState(false);
  const [bots, setBots] = useState<BotProfile[]>([]);
  const [botLoadError, setBotLoadError] = useState("");
  const [mainProfileId, setMainProfileId] = useState(() => {
    try { return localStorage.getItem(mainProfileKey) ?? ""; } catch { return ""; }
  });
  const [selectedPlayers, setSelectedPlayers] = useState<(string | null | undefined)[]>([undefined, null, null, null]);
  const [seasons, setSeasons] = useState(readSeasons);
  const seasonsRef = useRef(seasons);
  const [careerProfileId, setCareerProfileId] = useState<string | null>(null);
  const [careerError, setCareerError] = useState("");
  const [careerStorageError, setCareerStorageError] = useState("");
  const [startingCareer, setStartingCareer] = useState(false);
  const careerStartPending = useRef(false);
  const mainProfile = localPlayers.find((player) => player.id === mainProfileId);
  const careerProfile = localPlayers.find(({ id }) => id === (careerProfileId ?? mainProfile?.id ?? localPlayers[0]?.id));
  const season = careerProfile ? seasons[careerProfile.id] : undefined;
  const careerMatch = Boolean(game?.matchId && Object.values(seasons).some(({ tournament }) => tournament?.matchId === game.matchId));
  const resumeCareerMatch = Boolean(game?.matchId && game.matchId === season?.tournament?.matchId);
  const firstPlayer = selectedPlayers[0] === undefined ? mainProfile?.id ?? null : selectedPlayers[0];
  const playerSelections = selectedPlayers.map((id, index) =>
    index === 0 ? firstPlayer : id === firstPlayer && !id?.startsWith("bot:") ? null : id ?? null);
  const [profileName, setProfileName] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileLoadError, setProfileLoadError] = useState("");
  const [creatingProfile, setCreatingProfile] = useState(false);
  const [profileListRevision, setProfileListRevision] = useState(0);
  const checkoutPractice = Boolean(game?.training || game?.randomCheckout);
  const bullOff = game?.bullOff?.winnerIndex === null ? game.bullOff : undefined;
  const practiceTarget = game?.training?.target ?? game?.randomCheckout?.target;
  const cricketPlayer = cricket?.players[cricket.winnerIndex ?? cricket.activePlayerIndex];
  const callerActivity: CallerActivity | null = cricket && cricketPlayer ? {
    mode: "cricket", id: cricket.matchId, visit: cricket.visitIndex, completed: cricket.completed,
    score: cricket.visitPoints, finished: cricket.finished, player: cricketPlayer.name,
    slot: (cricket.winnerIndex ?? cricket.activePlayerIndex) + 1,
  } : around?.matchId ? {
    mode: "around", id: around.matchId, target: around.target, finished: around.finished,
  } : game?.matchId && practiceTarget !== undefined ? {
    mode: "checkout", id: game.matchId, target: practiceTarget, visit: game.history.length,
    completed: game.currentVisit.completed, score: game.currentVisit.total,
    checkout: game.currentVisit.checkout, bust: game.currentVisit.bust,
  } : game?.matchId && bullOff ? {
    mode: "bull-off", id: game.matchId, visit: bullOff.visitIndex, player: game.players[bullOff.playerIndex].name,
    slot: bullOff.playerIndex + 1,
  } : null;
  const caller = useCaller(checkoutPractice || bullOff ? null : game, callerActivity);
  const currentScoringVisit = game && !game.finished && game.currentVisit.completed ? game.currentVisit : undefined;
  const lastScoringVisit = currentScoringVisit ?? game?.history.at(-1);
  const scoringIndex = (game?.history.length ?? 0) - (currentScoringVisit ? 0 : 1);
  const feedbackId = bullOff ? `${game?.matchId}:bull` : game?.matchId ?? cricket?.matchId ?? around?.matchId;
  const dartCount = bullOff ? bullOff.visitIndex + Number(Boolean(bullOff.dart))
    : cricket ? cricket.dartsThrown
      : around ? around.dartsThrown
        : game ? game.history.reduce((total, visit) => total + visit.darts.length, 0) + (game.finished ? 0 : game.currentVisit.darts.length) : 0;
  const recentDarts = bullOff ? (bullOff.dart ? [bullOff.dart] : [])
    : cricket?.darts ?? around?.darts ?? (game
      ? [...game.history.slice(-3).flatMap((visit) => visit.darts), ...(game.finished ? [] : game.currentVisit.darts)]
      : []);
  const feedbackMatchId = game?.matchId ?? cricket?.matchId;
  const turn = bullOff ? `bull:${bullOff.visitIndex}:${bullOff.playerIndex}`
    : game && !game.finished && !checkoutPractice && game.players.length > 1
      ? `x01:${game.history.length}:${game.activePlayerIndex}`
      : cricket && !cricket.finished ? `cricket:${cricket.visitIndex}:${cricket.activePlayerIndex}` : undefined;
  const nextIsBot = game?.botPlayerIds?.includes(bullOff?.playerIndex ?? game.activePlayerIndex);
  const waitingForTakeout = bullOff ? Boolean(bullOff.dart) : game?.currentVisit.completed ?? cricket?.completed;
  const flash = usePlayFeedback({
    id: feedbackId, darts: dartCount, recent: recentDarts, visitIndex: scoringIndex,
    score: !bullOff && !lastScoringVisit?.bust ? lastScoringVisit?.total : undefined,
    matchId: feedbackMatchId, turn,
    turnReady: !nextIsBot && !waitingForTakeout && (!board?.connected || (!board.control && board.status === "throw")),
  });
  const celebration = flash && <ScoreCelebration key={flash.key} score={flash.score} />;
  const setupOpen = screen === "x01" && (!game || checkoutPractice || showSetup);
  const profilesOpen = screen === "players" || screen === "statistics";
  const trainingSetup = screen === "121" || screen === "around" || screen === "random-checkout";

  const [playerCount, setPlayerCount] = useState(2);
  const [names, setNames] = useState([
    "Player 1",
    "Player 2",
    "Player 3",
    "Player 4",
  ]);

  const [startScore, setStartScore] = useState(501);
  const [inMode, setInMode] = useState("single");
  const [outMode, setOutMode] = useState("double");
  const [legs, setLegs] = useState(3);
  const [sets, setSets] = useState(1);
  const [withBullOff, setWithBullOff] = useState(true);

  const needsBots = setupOpen || screen === "career";
  useEffect(() => {
    if (!needsBots || !apiConnected) return;
    const controller = new AbortController();

    async function loadBots() {
      try {
        const response = await fetch("/api/bots", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const availableBots: BotProfile[] = await response.json();
        if (!controller.signal.aborted) {
          setBots(availableBots);
          setBotLoadError("");
        }
      } catch {
        if (!controller.signal.aborted) setBotLoadError("Bots konnten nicht geladen werden.");
      }
    }

    void loadBots();
    return () => controller.abort();
  }, [needsBots, apiConnected]);

  useEffect(() => {
    if (!apiConnected) return;
    const controller = new AbortController();

    async function loadPlayers() {
      try {
        const response = await fetch("/api/players", { signal: controller.signal });
        if (!response.ok) throw new Error("Spielerprofile konnten nicht geladen werden.");
        const players: LocalPlayer[] = await response.json();
        if (!controller.signal.aborted) {
          setLocalPlayers(players);
          setProfilesLoaded(true);
          setProfileLoadError("");
        }
      } catch {
        if (!controller.signal.aborted) setProfileLoadError("Spielerprofile konnten nicht geladen werden.");
      }
    }

    void loadPlayers();
    return () => controller.abort();
  }, [setupOpen, screen, apiConnected, profileListRevision]);

  useEffect(() => {
    const protocol =
      window.location.protocol === "https:" ? "wss" : "ws";
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    function connect() {
      socket = new WebSocket(`${protocol}://${window.location.host}/ws`);
      socket.onopen = () => { if (!stopped) setWsConnected(true); };
      socket.onmessage = (event) => { if (!stopped) setBoard(JSON.parse(event.data)); };
      socket.onerror = () => socket.close();
      socket.onclose = () => {
        if (stopped) return;
        setWsConnected(false);
        setBoard(null);
        timer = setTimeout(connect, 1000);
      };
    }
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket.close();
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;

    async function loadGame() {
      const version = gamePollVersion.current;
      try {
        const response = await fetch("/api/game/state?includeCheckouts=true", {
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Backend unavailable");
        }

        const data = await response.json();

        if (!stopped && version === gamePollVersion.current) {
          setAround(data?.around ?? null);
          setCricket(data?.cricket ?? null);
          setAlternateManualDart(Boolean((data?.cricket || data?.around) && data.manualDartInVisit));
          const nextGame: GameState | null = data?.around || data?.cricket ? null : data;
          setGame(nextGame);
          if (nextGame?.finished && nextGame.matchId && nextGame.winnerId != null) {
            const entry = Object.values(seasonsRef.current).find(({ tournament }) => tournament?.matchId === nextGame.matchId);
            if (entry) updateSeason(recordResult(entry, nextGame.matchId, nextGame.winnerId === nextGame.players[0]?.id, undefined,
              nextGame.players.map(({ statistics }) => statistics)));
          }
          setApiConnected(true);
        }
      } catch {
        if (!stopped) setApiConnected(false);
      } finally {
        if (!stopped) {
          timer = setTimeout(loadGame, 250);
        }
      }
    }

    void loadGame();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  function resetX01Defaults() {
    setSelectedPlayers((previous) => [undefined, ...previous.slice(1)]);
    setWithBullOff(true);
  }

  function changeMainProfile(id: string) {
    setMainProfileId(id);
    try {
      if (id) localStorage.setItem(mainProfileKey, id);
      else localStorage.removeItem(mainProfileKey);
    } catch { /* Session only. */ }
  }

  async function startGame() {
    if ((checkoutPractice || around && !around.finished || cricket && !cricket.finished) &&
      !window.confirm("Das laufende Spiel beenden und ein X01-Match starten?")) return;
    setError("");
    const selections = playerSelections.slice(0, playerCount);

    try {
      const response = await fetch("/api/game/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          startScore,
          inMode,
          outMode,
          players: names.slice(0, playerCount),
          localPlayerIds: selections.map((selection) => selection?.startsWith("bot:") ? null : selection),
          botPlayerIds: selections.map((selection) => selection?.startsWith("bot:") ? selection.slice(4) : null),
          legsToWinSet: legs,
          setsToWinMatch: sets,
          bullOff: withBullOff && playerCount > 1,
          replaceMatchId: cricket?.matchId,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Spielstart fehlgeschlagen");
      }

      gamePollVersion.current++;
      setGame(data);
      setCricket(null);
      setStopGameError("");
      setAround(null);
      setCheckoutSelection({ key: "", index: 0 });
      setDartCorrection(null);
      setShowSetup(false);
    } catch (error) {
      setError((error as Error).message);
    }
  }

  function updateSeason(season: Season) {
    const next = { ...seasonsRef.current, [season.profileId]: season };
    seasonsRef.current = next;
    setSeasons(next);
    try {
      saveSeasons(next);
      setCareerStorageError("");
    } catch {
      setCareerStorageError("Die Karriere konnte im Browser nicht gespeichert werden.");
    }
  }

  function beginSeason(maxAverage: number) {
    if (!careerProfile || !bots.length) return;
    const created = createSeason(careerProfile.id, bots, maxAverage, season);
    updateSeason(created);
  }

  function chooseCareerEvent() {
    if (!season) return;
    const entered = enterEvent(season);
    updateSeason(entered);
  }

  async function playCareerMatch() {
    if (!careerProfile || !season?.tournament || careerStartPending.current) return;
    if (resumeCareerMatch) {
      setShowSetup(false);
      setScreen("career-match");
      return;
    }
    const opponent = nextOpponent(season);
    if (!opponent) return;
    if (!bots.some(({ id }) => id === opponent.botId)) {
      setCareerError("Die Bot-Stufe dieses Gegners fehlt in der Bot-Konfiguration.");
      return;
    }
    if ((game && !game.finished) || (around && !around.finished) || (cricket && !cricket.finished)) {
      setCareerError("Beende zuerst das laufende Spiel im entsprechenden Spielmodus.");
      return;
    }
    careerStartPending.current = true;
    setStartingCareer(true);
    setCareerError("");
    const tournament = season.tournament;
    try {
      const response = await fetch("/api/game/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startScore: 501, inMode: "single", outMode: "double",
          players: [careerProfile.name, opponent.name],
          localPlayerIds: [careerProfile.id, null], botPlayerIds: [null, opponent.botId],
          botDisplayNames: [null, opponent.name],
          botAverageRanges: [null, { min: opponent.averageMin, max: opponent.averageMax }],
          legsToWinSet: eventConfig(tournament.id).legs, setsToWinMatch: 1, bullOff: true,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.matchId) throw new Error(data.error || "Turnierpartie konnte nicht gestartet werden.");
      const matchId: string = data.matchId;
      updateSeason({ ...season, tournament: { ...tournament, matchId } });
      gamePollVersion.current++;
      setGame(data);
      setCricket(null);
      setAround(null);
      setDartCorrection(null);
      setCheckoutSelection({ key: "", index: 0 });
      setStopGameError("");
      setShowSetup(false);
      setScreen("career-match");
    } catch (error) {
      setCareerError((error as Error).message);
    } finally {
      careerStartPending.current = false;
      setStartingCareer(false);
    }
  }

  async function stopGame(matchId: string) {
    if (!window.confirm("Das laufende X01-Match beenden? Die Statistik dieses unvollständigen Matchs wird nicht gespeichert.")) return;
    setStoppingGame(true);
    setStopGameError("");
    try {
      const response = await fetch("/api/game/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Spiel konnte nicht beendet werden.");
      }
      gamePollVersion.current++;
      setGame((current) => current?.matchId === matchId ? null : current);
      setDartCorrection(null);
      setShowSetup(false);
      setScreen(careerMatch || screen === "career-match" ? "career" : "menu");
    } catch (error) {
      setStopGameError((error as Error).message);
    } finally {
      setStoppingGame(false);
    }
  }

  async function startCheckoutTraining(mode: "121" | "random-checkout", settings: object, playerId: string) {
    const activeMatch = game && !game.finished;
    if ((activeMatch || around && !around.finished || cricket && !cricket.finished) &&
      !window.confirm("Das laufende Spiel beenden und das neue Training starten?")) return;
    const response = await fetch(`/api/training/${mode}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...settings, playerId: playerId || undefined, replaceMatchId: cricket?.matchId ?? game?.matchId }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Training konnte nicht gestartet werden.");
    gamePollVersion.current++;
    setCricket(null);
    if (mode === "random-checkout") setRandomCheckoutResult(null);
    setDartCorrection(null);
    setAround(null);
    setGame(data);
  }

  async function startAround(mode: AroundMode, playerId: string, bull: boolean) {
    if ((game && !game.finished || cricket && !cricket.finished) &&
      !window.confirm("Das laufende Spiel beenden und Around the Cock starten?")) return;
    const response = await fetch("/api/training/around/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, bull, playerId: playerId || undefined, replaceMatchId: cricket?.matchId ?? game?.matchId }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Training konnte nicht gestartet werden.");
    gamePollVersion.current++;
    setCricket(null);
    setDartCorrection(null);
    setGame(null);
    setAround(data);
  }

  async function stopAround() {
    const response = await fetch("/api/training/around/stop", { method: "POST" });
    if (!response.ok) throw new Error("Training konnte nicht beendet werden.");
    setAround(null);
  }

  async function startCricket(names: [string, string]) {
    const active = game ?? around ?? cricket;
    if (active && !active.finished && !window.confirm("Das laufende Spiel beenden und Cricket starten?")) return;
    const response = await fetch("/api/cricket/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ names, replaceMatchId: active?.matchId }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Cricket konnte nicht gestartet werden.");
    gamePollVersion.current++;
    setGame(null);
    setAround(null);
    setDartCorrection(null);
    setCricket(data);
  }

  async function stopCricket(matchId: string) {
    if (!window.confirm("Das laufende Cricket-Match beenden?")) return;
    const response = await fetch("/api/cricket/stop", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matchId }),
    });
    if (!response.ok) throw new Error((await response.json()).error || "Cricket konnte nicht beendet werden.");
    gamePollVersion.current++;
    setCricket((current) => current?.matchId === matchId ? null : current);
  }

  async function stopCheckoutTraining(mode: "121" | "random-checkout") {
    const response = await fetch(`/api/training/${mode}/stop`, { method: "POST" });
    if (!response.ok) throw new Error("Training konnte nicht beendet werden.");
    if (mode === "random-checkout") setRandomCheckoutResult(await response.json());
    setDartCorrection(null);
    setGame((current) => (mode === "121" ? current?.training : current?.randomCheckout) ? null : current);
  }

  function editCurrentDart(index: number, dart: Dart | null) {
    if (savingCorrection || endingManualVisit) return;
    const alternate = cricket ?? around;
    if (alternate?.matchId) editDart(alternate.matchId, alternate.visitIndex, index, dart);
    else if (game?.matchId) editDart(game.matchId, game.history.length, index, dart);
  }

  async function confirmBullThrow(matchId: string, visitIndex: number, correction?: BullThrowCorrection) {
    const response = await fetch("/api/game/bull/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matchId, visitIndex, ...correction }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Der Wurf konnte nicht übernommen werden.");
    gamePollVersion.current++;
    setGame((current) => current?.matchId === matchId ? data : current);
  }

  function updateCorrectedGame(data: GameState | { cricket?: CricketState; around?: AroundState; manualDartInVisit?: boolean }, matchId: string) {
    gamePollVersion.current++;
    if ("cricket" in data && data.cricket) {
      const updated = data.cricket;
      setCricket((current) => current?.matchId === matchId ? updated : current);
    } else if ("around" in data && data.around) {
      const updated = data.around;
      setAround((current) => current?.matchId === matchId ? updated : current);
    } else if ("currentVisit" in data) {
      setGame((current) => current?.matchId === matchId ? data : current);
      return;
    }
    setAlternateManualDart(Boolean(data.manualDartInVisit));
  }

  function editDart(matchId: string, visitIndex: number, dartIndex: number, expectedDart: Dart | null) {
    setDartCorrection({ matchId, visitIndex, dartIndex, expectedDart });
    setCorrectionError("");
  }

  async function finishManualVisit(matchId: string, visitIndex: number) {
    setEndingManualVisit(true);
    setManualVisitError("");
    try {
      const response = await fetch("/api/game/end-visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId, visitIndex }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Die Aufnahme konnte nicht abgeschlossen werden.");
      updateCorrectedGame(data, matchId);
      setDartCorrection(null);
    } catch (error) {
      setManualVisitError((error as Error).message);
    } finally {
      setEndingManualVisit(false);
    }
  }

  async function saveDartCorrection(target: DartCorrection, dart: Dart) {
    setSavingCorrection(true);
    setCorrectionError("");
    try {
      const response = await fetch("/api/game/correct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...target, dart }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Die Korrektur konnte nicht gespeichert werden.");
      updateCorrectedGame(data, target.matchId);
      setDartCorrection(null);
    } catch (error) {
      setCorrectionError((error as Error).message);
    } finally {
      setSavingCorrection(false);
    }
  }

  async function createProfile() {
    setProfileError("");
    setCreatingProfile(true);
    try {
      const response = await fetch("/api/players", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: profileName }),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Spielerprofil konnte nicht erstellt werden.");
      }
      setProfileName("");
      setProfileListRevision((revision) => revision + 1);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Spielerprofil konnte nicht erstellt werden.");
    } finally {
      setCreatingProfile(false);
    }
  }

  const botTurn = game?.botPlayerIds?.includes(game.activePlayerIndex);
  const lastHumanVisitIndex = game?.history.findLastIndex((visit) => !game.botPlayerIds?.includes(visit.playerId)) ?? -1;
  const lastHumanVisit = game?.history[lastHumanVisitIndex];
  const checkoutRoutes = apiConnected && game && !game.finished && !game.currentVisit.completed
    ? game.checkouts ?? []
    : [];
  const checkoutKey = JSON.stringify([
    game?.activePlayerIndex, game?.history.length, game?.currentVisit.darts.length, checkoutRoutes,
  ]);
  const checkoutIndex = checkoutSelection.key === checkoutKey ? checkoutSelection.index : 0;
  const checkoutRoute = checkoutRoutes[checkoutIndex] ?? [];
  let boardLight = "offline";
  let boardLabel = "Board offline";
  if (wsConnected && board) {
    if (board.control) {
      boardLight = board.control === "error" ? "offline" : "waiting";
      boardLabel = boardControlLabels[board.control];
    } else if (board.status === "stopped") {
      boardLight = "waiting";
      boardLabel = "Autodarts gestoppt";
    } else if (board.connected) {
      boardLight = board.status === "throw" ? "online" : "waiting";
      boardLabel = board.status === "throw" ? "Board bereit"
        : board.status.startsWith("takeout") ? "Darts entnehmen" : "Board wartet";
    }
  }
  const alternate = cricket ?? around;
  const renderCorrection = dartCorrection && dartCorrection.matchId === (alternate?.matchId ?? game?.matchId) ? (renderBoard?: RenderCorrectionBoard) => (
    <DartCorrectionEditor
      key={`${dartCorrection.visitIndex}:${dartCorrection.dartIndex}`}
      dartIndex={dartCorrection.dartIndex}
      expected={dartCorrection.expectedDart}
      canSave={apiConnected}
      saving={savingCorrection}
      error={correctionError}
      renderBoard={renderBoard}
      onConfirm={(dart) => void saveDartCorrection(dartCorrection, dart)}
      onCancel={() => setDartCorrection(null)}
    />
  ) : null;
  const currentMatchId = alternate?.matchId ?? game?.matchId;
  const currentVisitIndex = alternate?.visitIndex ?? game?.history.length ?? 0;
  const manualCompletion = alternate
    ? alternateManualDart && alternate.completed && !alternate.finished
    : game?.manualDartInVisit && game.currentVisit.completed && !game.finished && !botTurn;
  const manualVisitEnd = manualCompletion && currentMatchId && (
    <div className="actions">
      <button
        type="button"
        title="Entferne die Darts vor dem Abschliessen."
        disabled={!apiConnected || savingCorrection || endingManualVisit}
        onClick={() => void finishManualVisit(currentMatchId, currentVisitIndex)}
      >
        Aufnahme abschliessen
      </button>
      {manualVisitError && <p className="offline" role="alert">{manualVisitError}</p>}
    </div>
  );

  return (
    <DartCorrectionContext.Provider value={renderCorrection}>
    <main className={screen === "menu" ? "app app-home" : "app"}>
      <header className="header">
        <div>
          <h1>
            <a
              className="home-link"
              href="/"
              aria-label="Scuffed Darts – Hauptmenü"
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                setScreen("menu");
              }}
            >
              SCUFFED <span>DARTS</span>
            </a>
          </h1>
          {screen === "career-match" && <div className="subtitle">KARRIERE · TURNIERPARTIE</div>}
          {screen === "x01" && <div className="subtitle">X01 MATCH CENTER</div>}
        </div>

        <div className="header-controls">
          <div className="header-board-tools">
            <div className="connections">
              <div className={apiConnected ? "online" : "offline"}>
                ● Backend {apiConnected ? "online" : "offline"}
              </div>
              <div className={boardLight} role="status">● {boardLabel}</div>
            </div>
            <BoardControls apiConnected={apiConnected} />
          </div>
          <ThemeSettings
            caller={caller}
            profiles={localPlayers}
            mainProfileId={mainProfile?.id ?? ""}
            onMainProfileChange={changeMainProfile}
            names={[...localPlayers.map((player) => player.name), ...(game?.players.map((player) => player.name) ?? []), ...(cricket?.players.map((player) => player.name) ?? []), ...names.slice(0, playerCount)].filter((name) => name.trim())}
          />
        </div>
      </header>

      {screen !== "menu" && (
        <nav className="menu-nav" aria-label="Navigation">
          {screen === "career-match" ? (
            <button type="button" onClick={() => setScreen("career")}>Zur Karriere</button>
          ) : <button type="button" onClick={() => setScreen(trainingSetup ? "training" : "menu")}>
            {trainingSetup ? "← Training" : "← Hauptmenü"}
          </button>}
        </nav>
      )}

      {screen === "menu" && (
        <>
          <PlayerStatsBanner
            players={localPlayers}
            loaded={profilesLoaded}
            error={profileLoadError}
            onPlayer={(id) => {
              setStatisticsMode("x01");
              setStatisticsPlayer(id);
              setScreen("statistics");
            }}
            onCreatePlayer={() => setScreen("players")}
          />
          <nav className="menu-tiles home-tiles" aria-label="Hauptmenü">
            <button
              type="button"
              className="menu-tile menu-tile-primary"
              onClick={() => {
                resetX01Defaults();
                setShowSetup(false);
                setScreen(careerMatch && !game?.finished ? "career-match" : "x01");
              }}
            >
              <strong>X01</strong>
              <span>{game && !checkoutPractice ? (game.finished ? "Matchübersicht öffnen" : "Laufendes Match öffnen") : "301, 501, 701 oder 901 spielen"}</span>
            </button>
            <button type="button" className="menu-tile home-training" onClick={() => setScreen("training")}>
              <strong>Training</strong>
              <span>Checkouts und Segmente</span>
            </button>
            <button type="button" className="menu-tile home-cricket" onClick={() => setScreen("cricket")}>
              <strong>Cricket</strong>
              <span>{cricket ? (cricket.finished ? "Ergebnis ansehen" : "Laufendes Match öffnen") : "15 bis 20 und Bull"}</span>
            </button>
            <button type="button" className="menu-tile home-career" onClick={() => setScreen("career")}>
              <strong>Karriere</strong><span>Turniere spielen und fürs Saisonfinale qualifizieren</span>
            </button>
            <button type="button" className="menu-tile home-players" onClick={() => setScreen("players")}>
              <strong>Spieler hinzufügen</strong>
            </button>
            <button type="button" className="menu-tile home-statistics" onClick={() => {
              setStatisticsPlayer(null);
              setScreen("statistics");
            }}>
              <strong>Statistiken</strong>
              <span>X01 und Training</span>
            </button>
          </nav>
        </>
      )}

      {screen === "training" && (
        <nav className="menu-tiles" aria-label="Trainingsspiele">
          <button type="button" className="menu-tile" onClick={() => setScreen("121")}>
            <strong>121</strong>
            <span>{game?.training ? "Training fortsetzen" : "Checkouts trainieren"}</span>
          </button>
          <button type="button" className="menu-tile" onClick={() => setScreen("around")}>
            <strong>Around the Cock</strong>
            <span>{around && !around.finished ? "Training fortsetzen" : "Segmente von 1 bis 20 treffen"}</span>
          </button>
          <button type="button" className="menu-tile" onClick={() => setScreen("random-checkout")}>
            <strong>RandomAh Checkout</strong>
            <span>{game?.randomCheckout ? "Training fortsetzen" : "Zufällige Checkout-Ziele"}</span>
          </button>
        </nav>
      )}

      {screen === "cricket" && <>
        <Cricket state={cricket} profiles={localPlayers} apiConnected={apiConnected} onStart={startCricket} onStop={stopCricket} onEditDart={editCurrentDart} />
        {cricket && manualVisitEnd}
      </>}

      {screen === "around" && (
        <><AroundTheCock
          state={around}
          profiles={localPlayers}
          apiConnected={apiConnected}
          onStart={startAround}
          onStop={stopAround}
          onEditDart={editCurrentDart}
        />
        {around && manualVisitEnd}
        </>
      )}

      {screen === "121" && (
        <>
          <Training121
            celebration={celebration}
            training={game?.training}
            visit={game?.currentVisit}
            remaining={game?.players[0]?.remaining}
            checkout={checkoutRoutes[0] ?? []}
            apiConnected={apiConnected}
            profiles={localPlayers}
            onStart={(visits, checkpointMode, id) => startCheckoutTraining("121", { visits, checkpointMode }, id)}
            onStop={() => stopCheckoutTraining("121")}
            onEditDart={editCurrentDart}
          />
          {game?.training && manualVisitEnd}
        </>
      )}

      {screen === "random-checkout" && (
        <>
          <RandomCheckout
            celebration={celebration}
            training={game?.randomCheckout}
            result={randomCheckoutResult}
            visit={game?.currentVisit}
            remaining={game?.players[0]?.remaining}
            checkout={checkoutRoutes[0] ?? []}
            apiConnected={apiConnected}
            profiles={localPlayers}
            onStart={(visits, ranges, id) => startCheckoutTraining("random-checkout", { visits, ranges }, id)}
            onStop={() => stopCheckoutTraining("random-checkout")}
            onEditDart={editCurrentDart}
          />
          {game?.randomCheckout && manualVisitEnd}
        </>
      )}

      {screen === "career" && (
        <Career key={careerProfile?.id} profiles={localPlayers} profileId={careerProfile?.id ?? ""} season={season}
          selectProfile={(id) => { setCareerProfileId(id); setCareerError(""); }}
          create={beginSeason} enter={chooseCareerEvent} skip={() => { if (season) updateSeason(skipEvent(season)); }} play={() => void playCareerMatch()}
          resume={resumeCareerMatch} busy={startingCareer} ready={apiConnected && bots.length > 0}
          error={careerError || careerStorageError || botLoadError || profileLoadError} />
      )}

      {setupOpen && (
        <section className="setup panel">
          <h2>Neues Spiel</h2>

          <div className="x01-rules">
            <fieldset className="setup-grid">
              <legend>Match</legend>
              <label>
                Startpunkte
                <select value={startScore} onChange={(event) => setStartScore(Number(event.target.value))}>
                  {[301, 501, 701, 901].map((score) => <option key={score} value={score}>{score}</option>)}
                </select>
              </label>
              <label>
                Anzahl Spieler
                <select value={playerCount} onChange={(event) => setPlayerCount(Number(event.target.value))}>
                  {[1, 2, 3, 4].map((count) => <option key={count} value={count}>{count}</option>)}
                </select>
              </label>
            </fieldset>
            <fieldset className="setup-grid">
              <legend>Spielregeln</legend>
              <label>
                Einstieg
                <select value={inMode} onChange={(event) => setInMode(event.target.value)}>
                  <option value="single">Single In</option>
                  <option value="double">Double In</option>
                  <option value="master">Master In</option>
                </select>
              </label>
              <label>
                Checkout
                <select value={outMode} onChange={(event) => setOutMode(event.target.value)}>
                  <option value="double">Double Out</option>
                  <option value="single">Single Out</option>
                  <option value="master">Master Out</option>
                </select>
              </label>
            </fieldset>
            <fieldset className="setup-grid">
              <legend>Matchformat</legend>
              <label>
                Legs zum Setgewinn
                <select value={legs} onChange={(event) => setLegs(Number(event.target.value))}>
                  {matchLengths.map((count) => <option key={count} value={count}>{count}</option>)}
                </select>
              </label>
              <label>
                Sets zum Matchgewinn
                <select value={sets} onChange={(event) => setSets(Number(event.target.value))}>
                  {matchLengths.map((count) => <option key={count} value={count}>{count}</option>)}
                </select>
              </label>
            </fieldset>
          </div>

          {playerCount > 1 && (
            <label className="training-checkbox">
              <input type="checkbox" checked={withBullOff} onChange={(event) => setWithBullOff(event.target.checked)} />
              Vor dem Spiel ausbullen
            </label>
          )}

          <h3>Spieler</h3>
          {profileLoadError && <p className="offline" role="alert">{profileLoadError}</p>}
          {botLoadError && <p className="offline" role="alert">{botLoadError}</p>}

          <div className="setup-grid">
            {names.slice(0, playerCount).map((name, index) => (
              <div className="player-slot" key={index}>
                <label>
                  Spieler {index + 1}
                  <select
                    value={playerSelections[index] ?? ""}
                    onChange={(event) => {
                      const selected = event.target.value || null;
                      setSelectedPlayers((previous) => previous.map((id, i) => {
                        if (i === index) return selected;
                        return id === selected && !selected?.startsWith("bot:") ? null : id;
                      }));
                    }}
                  >
                    <option value="">Gast</option>
                    {localPlayers.map((player) => (
                      <option
                        key={player.id}
                        value={player.id}
                        disabled={playerSelections.slice(0, playerCount).some((id, i) => i !== index && id === player.id)}
                      >
                        {player.name}
                      </option>
                    ))}
                    {bots.length > 0 && (
                      <optgroup label="Bots">
                        {bots.map((bot) => (
                          <option key={bot.id} value={`bot:${bot.id}`}>
                            {bot.name} · Ø {bot.averageMin}–{bot.averageMax}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </label>
                {!playerSelections[index] && (
                  <label>
                    Gastname
                    <input
                      value={name}
                      onChange={(event) =>
                        setNames((previous) =>
                          previous.map((value, i) => i === index ? event.target.value : value)
                        )
                      }
                    />
                  </label>
                )}
              </div>
            ))}
          </div>

          {error && <p className="offline">{error}</p>}

          <div className="actions">
            <button
              className="primary"
              onClick={startGame}
              disabled={!apiConnected}
            >
              Spiel starten
            </button>

            {game && !checkoutPractice && (
              <button onClick={() => setShowSetup(false)}>
                Zurück
              </button>
            )}
          </div>
        </section>
      )}

      {screen === "statistics" && statisticsPlayer && statisticsMode === "training" && (
        <PlayerTrainingStatistics key={statisticsPlayer} playerId={statisticsPlayer} onBack={() => setStatisticsPlayer(null)} />
      )}

      {screen === "statistics" && statisticsPlayer && statisticsMode === "x01" && (
        <PlayerStatistics
          key={statisticsPlayer}
          playerId={statisticsPlayer}
          onBack={() => setStatisticsPlayer(null)}
          onReset={() => setProfileListRevision((revision) => revision + 1)}
        />
      )}

      {profilesOpen && !(screen === "statistics" && statisticsPlayer) && (
        <section className="setup panel" aria-labelledby="profiles-heading">
          <h2 id="profiles-heading">
            {screen === "statistics" ? "Statistiken" : "Spieler"}
          </h2>
          {screen === "statistics" && (
            <nav className="statistics-modes" aria-label="Statistikbereich">
              <button type="button" aria-pressed={statisticsMode === "x01"} onClick={() => setStatisticsMode("x01")}>X01</button>
              <button type="button" aria-pressed={statisticsMode === "training"} onClick={() => setStatisticsMode("training")}>Training</button>
            </nav>
          )}
          {screen === "players" && (
            <form
              className="profile-form"
              onSubmit={(event) => {
                event.preventDefault();
                void createProfile();
              }}
            >
              <label>
                Name
                <input value={profileName} onChange={(event) => setProfileName(event.target.value)} maxLength={60} required />
              </label>
              <button disabled={!apiConnected || creatingProfile || !profileName.trim()}>
                Spieler erstellen
              </button>
            </form>
          )}
          {screen === "players" && profileError && <p className="offline" role="alert">{profileError}</p>}
          {profileLoadError && <p className="offline" role="alert">{profileLoadError}</p>}
          {localPlayers.length > 0 && (
            <ul className="profile-list">
              {localPlayers.map((player) => (
                <li key={player.id}>
                  {screen === "statistics" && (
                    <button type="button" className="player-statistics-link" onClick={() => setStatisticsPlayer(player.id)}>
                      <strong>{player.name}</strong>
                      {statisticsMode === "x01" && (
                        <>
                          <span>{player.matches} Matches · {player.wins} Siege</span>
                          <span>
                            3-Dart-Average {player.threeDartAverage.toFixed(2)} · First 9 {player.first9Average.toFixed(2)} · Checkout {player.checkoutPercentage.toFixed(1)}%
                          </span>
                        </>
                      )}
                    </button>
                  )}
                  {screen === "players" && <strong>{player.name}</strong>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {(screen === "x01" || screen === "career-match") && game && !checkoutPractice && !showSetup && (
        <>
          <div className="match-info">
            <span>
              {game.config.startScore} / {game.config.inMode} IN
              / {game.config.outMode} OUT
            </span>
            <span>
              LEG {game.leg} · SET {game.set}
            </span>
          </div>

          {!apiConnected && (
            <div className="status warning">
              Backend nicht erreichbar – Spielstand möglicherweise
              veraltet
            </div>
          )}

          {game.bullOff?.winnerIndex != null && game.history.length === 0 && (
            <p className="status">{game.players[game.bullOff.winnerIndex].name} hat das Ausbullen gewonnen und beginnt.</p>
          )}
          {bullOff && game.matchId ? (
            <BullOffView key={`${game.matchId}:${bullOff.visitIndex}`} state={bullOff} players={game.players}
              botTurn={Boolean(game.botPlayerIds?.includes(bullOff.playerIndex))} apiConnected={apiConnected}
              onConfirm={(correction) => confirmBullThrow(game.matchId!, bullOff.visitIndex, correction)} />
          ) : game.finished ? (
            <MatchSummary players={game.players} winnerId={game.winnerId} history={game.history}
              doubleOut={game.config.outMode === "double"} />
          ) : (
            <div className="game-layout">
              <div className="panel game-board">
                <VisitDartboard camera={!botTurn} darts={game.currentVisit.darts} disabled={!apiConnected || savingCorrection || endingManualVisit}
                  onEdit={game.matchId && !botTurn ? editCurrentDart : undefined} />
              </div>
              <div className="game-scoring">
              {celebration}
              <section className="players">
                {game.players.map((player, index) => {
                  const active = index === game.activePlayerIndex;
                  const { average, first9, checkoutPercentage } = scoringRates(player.statistics);

                  return (
                    <article
                      key={player.id}
                      className={`player panel ${active ? "active" : ""}`}
                    >
                      <div className="player-header">
                        <h2>{player.name}</h2>
                        {active && <span>{botTurn ? "BOT AM ZUG" : "AM ZUG"}</span>}
                      </div>

                      <div className={player.remaining === 0 && game.config.outMode === "double" && game.currentVisit.checkout
                        ? "score checkout-zero" : "score"}>{player.remaining}</div>

                      <div className="stats">
                        <div>
                          <small>AVERAGE</small>
                          <strong>{average.toFixed(2)}</strong>
                        </div>
                        <div>
                          <small>FIRST 9</small>
                          <strong>{first9.toFixed(2)}</strong>
                        </div>
                        <div>
                          <small>CHECKOUT</small>
                          <strong>
                            {checkoutPercentage.toFixed(1)}%
                          </strong>
                        </div>
                        <div>
                          <small>LEGS</small>
                          <strong>{player.legs}</strong>
                        </div>
                        <div>
                          <small>SETS</small>
                          <strong>{player.sets}</strong>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>

              <section className="visit panel">
                <div className="visit-heading">
                  <h3>Aktuelle Aufnahme</h3>
                </div>

                <DartFields
                  darts={game.currentVisit.darts}
                  checkout={checkoutRoute}
                  completed={game.currentVisit.completed}
                  disabled={!apiConnected || savingCorrection || endingManualVisit}
                  onEdit={game.matchId && !botTurn ? editCurrentDart : undefined}
                />

                {checkoutRoutes.length > 1 && (
                  <button
                    type="button"
                    className="checkout-next"
                    onClick={() => setCheckoutSelection({ key: checkoutKey, index: (checkoutIndex + 1) % checkoutRoutes.length })}
                  >
                    Checkout-Weg {checkoutIndex + 1}/{checkoutRoutes.length} →
                  </button>
                )}

                <div className="visit-total">
                  <span>Aufnahmepunkte</span>
                  <strong>{game.currentVisit.total}</strong>
                </div>

                <div
                  className={`status ${
                    game.currentVisit.bust ? "warning" : ""
                  }`}
                >
                  {game.currentVisit.checkout
                    ? botTurn ? "GAME SHOT" : "GAME SHOT – Bitte Darts entfernen"
                    : botTurn
                    ? `${game.players[game.activePlayerIndex].name} spielt`
                    : game.currentVisit.bust
                      ? "BUST – Aufnahme beendet"
                      : game.currentVisit.completed
                          ? "Bitte Darts entfernen"
                          : `${game.players[game.activePlayerIndex].name} ist am Zug`}
                </div>
              </section>
              </div>
            </div>
          )}

          {!bullOff && <LiveMatchStatistics key={game.matchId} players={game.players} history={game.history} currentVisit={game.finished ? undefined : game.currentVisit} />}

          {lastHumanVisit && game.matchId && (
            <details className="panel recent-visit">
              <summary>Letzte Spieleraufnahme korrigieren</summary>
              <p>{game.players.find((player) => player.id === lastHumanVisit.playerId)?.name} · {lastHumanVisit.total} Punkte</p>
              <div className="recent-visit-darts">
                {lastHumanVisit.darts.map((dart, index) => (
                  <button
                    type="button"
                    key={index}
                    disabled={!apiConnected || savingCorrection}
                    onClick={() => {
                      if (game.matchId) editDart(game.matchId, lastHumanVisitIndex, index, dart);
                    }}
                  >
                    Dart {index + 1} · {dartName(dart)}
                  </button>
                ))}
              </div>
            </details>
          )}

          {game.finished && renderCorrection?.()}
          {manualVisitEnd}

          <div className={game.finished ? undefined : "x01-match-toolbar"}>
            <div className="actions x01-match-actions">
              {screen === "career-match" ? (
                game.finished && <button type="button" className="primary" onClick={() => setScreen("career")}>Zur Karriere</button>
              ) : <IconButton icon="+" label="Neues Spiel" disabled={stoppingGame} onClick={() => {
                resetX01Defaults();
                setShowSetup(true);
              }} />}
              {!game.finished && game.matchId && (
                <IconButton icon="×" label={stoppingGame ? "Wird beendet …" : "Spiel beenden"}
                  className="danger-button" disabled={!apiConnected || stoppingGame} onClick={() => {
                  if (game.matchId) void stopGame(game.matchId);
                }} />
              )}
            </div>
            {stopGameError && <p className="offline" role="alert">{stopGameError}</p>}
          </div>
        </>
      )}

      <footer>SCUFFED DARTS · LOCAL DEVELOPMENT · v0.1.0</footer>
    </main>
    </DartCorrectionContext.Provider>
  );
}

export default App;
