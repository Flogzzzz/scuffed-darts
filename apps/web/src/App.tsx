import { useEffect, useState } from "react";
import { DartCorrectionEditor } from "./DartCorrectionEditor";
import { BoardResetButton } from "./BoardResetButton";
import { AroundTheCock, type AroundMode, type AroundState } from "./AroundTheCock";
import { PlayerTrainingStatistics } from "./PlayerTrainingStatistics";
import { PlayerStatistics } from "./PlayerStatistics";
import { Training121, type Training121State } from "./Training121";
import { dartName, type DartHit as Dart } from "./dartboard";
import { MatchSummary, scoringRates, type MatchStatistics } from "./MatchSummary";
import "./App.css";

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
  matchId?: string;
  botPlayerIds?: number[];
  checkouts?: Dart[][];
  config: {
    startScore: number;
    inMode: string;
    outMode: string;
  };
  players: Player[];
  activePlayerIndex: number;
  currentVisit: {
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
  history: { playerId: number; total: number; checkout: boolean; darts: Dart[] }[];
}

interface DartCorrection {
  matchId: string;
  visitIndex: number;
  dartIndex: number;
  expectedDart: Dart;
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
  reset: "resetting" | "waiting" | null;
}

interface LocalPlayer {
  id: string;
  name: string;
  matches: number;
  wins: number;
  threeDartAverage: number;
  first9Average: number;
  checkoutPercentage: number;
}

type Screen = "menu" | "x01" | "players" | "statistics" | "training" | "121" | "around";

function App() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [statisticsPlayer, setStatisticsPlayer] = useState<string | null>(null);
  const [statisticsMode, setStatisticsMode] = useState<"x01" | "training">("x01");
  const [around, setAround] = useState<AroundState | null>(null);
  const [game, setGame] = useState<GameState | null>(null);
  const [board, setBoard] = useState<BoardUpdate | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [apiConnected, setApiConnected] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [error, setError] = useState("");
  const [checkoutSelection, setCheckoutSelection] = useState({ key: "", index: 0 });
  const [dartCorrection, setDartCorrection] = useState<DartCorrection | null>(null);
  const [correctionError, setCorrectionError] = useState("");
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [localPlayers, setLocalPlayers] = useState<LocalPlayer[]>([]);
  const [bots, setBots] = useState<BotProfile[]>([]);
  const [botLoadError, setBotLoadError] = useState("");
  const [playerSelections, setPlayerSelections] = useState<(string | null)[]>([null, null, null, null]);
  const [profileName, setProfileName] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileLoadError, setProfileLoadError] = useState("");
  const [creatingProfile, setCreatingProfile] = useState(false);
  const [profileListRevision, setProfileListRevision] = useState(0);
  const setupOpen = screen === "x01" && (!game || Boolean(game.training) || showSetup);
  const profilesOpen = screen === "players" || screen === "statistics";
  const trainingSetup = screen === "121" || screen === "around";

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

  useEffect(() => {
    if (!setupOpen || !apiConnected) return;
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
  }, [setupOpen, apiConnected]);

  useEffect(() => {
    if ((!setupOpen && !profilesOpen && !trainingSetup) || !apiConnected) return;
    const controller = new AbortController();

    async function loadPlayers() {
      try {
        const response = await fetch("/api/players", { signal: controller.signal });
        if (!response.ok) throw new Error("Spielerprofile konnten nicht geladen werden.");
        const players: LocalPlayer[] = await response.json();
        if (!controller.signal.aborted) {
          setLocalPlayers(players);
          setProfileLoadError("");
        }
      } catch {
        if (!controller.signal.aborted) setProfileLoadError("Spielerprofile konnten nicht geladen werden.");
      }
    }

    void loadPlayers();
    return () => controller.abort();
  }, [setupOpen, profilesOpen, trainingSetup, screen, apiConnected, profileListRevision]);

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
      try {
        const response = await fetch("/api/game/state?includeCheckouts=true", {
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Backend unavailable");
        }

        const data = await response.json();

        if (!stopped) {
          setAround(data?.around ?? null);
          setGame(data?.around ? null : data);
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

  async function startGame() {
    if ((game?.training || around && !around.finished) &&
      !window.confirm("Das laufende Training beenden und ein X01-Match starten?")) return;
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
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Spielstart fehlgeschlagen");
      }

      setGame(data);
      setAround(null);
      setCheckoutSelection({ key: "", index: 0 });
      setDartCorrection(null);
      setShowSetup(false);
    } catch (error) {
      setError((error as Error).message);
    }
  }

  async function startTraining(visits: number, checkpointMode: Training121State["checkpointMode"], playerId: string) {
    const activeMatch = game && !game.finished && !game.training;
    if (activeMatch && !window.confirm("Das laufende X01-Match beenden und das 121-Training starten?")) return;
    if (around && !around.finished && !window.confirm("Around the Cock beenden und 121 starten?")) return;
    const response = await fetch("/api/training/121/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visits, checkpointMode, playerId: playerId || undefined, replaceMatchId: activeMatch ? game.matchId : undefined }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Training konnte nicht gestartet werden.");
    setDartCorrection(null);
    setAround(null);
    setGame(data);
  }

  async function startAround(mode: AroundMode, playerId: string) {
    if (game && !game.finished && !window.confirm("Das laufende Spiel beenden und Around the Cock starten?")) return;
    const response = await fetch("/api/training/around/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, playerId: playerId || undefined, replaceMatchId: game?.matchId }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Training konnte nicht gestartet werden.");
    setDartCorrection(null);
    setGame(null);
    setAround(data);
  }

  async function stopAround() {
    const response = await fetch("/api/training/around/stop", { method: "POST" });
    if (!response.ok) throw new Error("Training konnte nicht beendet werden.");
    setAround(null);
  }

  async function stopTraining() {
    const response = await fetch("/api/training/121/stop", { method: "POST" });
    if (!response.ok) throw new Error("Training konnte nicht beendet werden.");
    setDartCorrection(null);
    setGame((current) => current?.training ? null : current);
  }

  function editDart(matchId: string, visitIndex: number, dartIndex: number, expectedDart: Dart) {
    setDartCorrection({ matchId, visitIndex, dartIndex, expectedDart });
    setCorrectionError("");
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
      setGame((current) => current?.matchId === data.matchId ? data : current);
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
    if (board.reset) {
      boardLight = "waiting";
      boardLabel = board.reset === "resetting" ? "Board-Reset läuft" : "Warte auf leeres Board";
    } else if (board.connected) {
      boardLight = board.status === "throw" ? "online" : "waiting";
      boardLabel = board.status === "throw" ? "Board bereit"
        : board.status.startsWith("takeout") ? "Darts entnehmen" : "Board wartet";
    }
  }
  const correctionEditor = dartCorrection && dartCorrection.matchId === game?.matchId && (
    <DartCorrectionEditor
      key={`${dartCorrection.visitIndex}:${dartCorrection.dartIndex}`}
      dartIndex={dartCorrection.dartIndex}
      expected={dartCorrection.expectedDart}
      canSave={apiConnected}
      saving={savingCorrection}
      error={correctionError}
      onConfirm={(dart) => void saveDartCorrection(dartCorrection, dart)}
      onCancel={() => setDartCorrection(null)}
    />
  );

  return (
    <main className="app">
      <header className="header">
        <div>
          <h1>
            SCUFFED <span>DARTS</span>
          </h1>
          {screen === "x01" && <div className="subtitle">X01 MATCH CENTER</div>}
        </div>

        <div className="connections">
          <div className={apiConnected ? "online" : "offline"}>
            ● Backend {apiConnected ? "online" : "offline"}
          </div>

          <div className={boardLight} role="status">● {boardLabel}</div>
        </div>
      </header>

      {screen !== "menu" && (
        <nav className="menu-nav" aria-label="Navigation">
          <button type="button" onClick={() => setScreen(trainingSetup ? "training" : "menu")}>
            {trainingSetup ? "← Training" : "← Hauptmenü"}
          </button>
        </nav>
      )}

      {screen === "menu" && (
        <nav className="menu-tiles" aria-label="Hauptmenü">
          <button
            type="button"
            className="menu-tile menu-tile-primary"
            onClick={() => {
              setShowSetup(false);
              setScreen("x01");
            }}
          >
            <strong>X01</strong>
            <span>{game && !game.training ? (game.finished ? "Matchübersicht öffnen" : "Laufendes Match öffnen") : "301, 501, 701 oder 901 spielen"}</span>
          </button>
          <button type="button" className="menu-tile" onClick={() => setScreen("players")}>
            <strong>Spieler</strong>
            <span>Lokale Spielerprofile anlegen</span>
          </button>
          <button type="button" className="menu-tile" onClick={() => {
            setStatisticsPlayer(null);
            setScreen("statistics");
          }}>
            <strong>Statistiken</strong>
            <span>X01- und Trainingsstatistiken</span>
          </button>
          <button type="button" className="menu-tile" onClick={() => setScreen("training")}>
            <strong>Training</strong>
            <span>121 und Around the Cock</span>
          </button>
        </nav>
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
        </nav>
      )}

      {screen === "around" && (
        <AroundTheCock
          state={around}
          profiles={localPlayers}
          apiConnected={apiConnected}
          onStart={startAround}
          onStop={stopAround}
        />
      )}

      {screen === "121" && (
        <>
          <Training121
            training={game?.training}
            visit={game?.currentVisit}
            remaining={game?.players[0]?.remaining}
            checkout={checkoutRoutes[0] ?? []}
            apiConnected={apiConnected}
            profiles={localPlayers}
            onStart={startTraining}
            onStop={stopTraining}
            onEditDart={(index, dart) => {
              if (game?.training && game.matchId && !savingCorrection) editDart(game.matchId, game.history.length, index, dart);
            }}
          />
          {game?.training && correctionEditor}
        </>
      )}

      {setupOpen && (
        <section className="setup panel">
          <h2>Neues Spiel</h2>

          <div className="setup-grid">
            <label>
              Startpunkte
              <select
                value={startScore}
                onChange={(e) =>
                  setStartScore(Number(e.target.value))
                }
              >
                <option value={301}>301</option>
                <option value={501}>501</option>
                <option value={701}>701</option>
                <option value={901}>901</option>
              </select>
            </label>

            <label>
              Anzahl Spieler
              <select
                value={playerCount}
                onChange={(e) =>
                  setPlayerCount(Number(e.target.value))
                }
              >
                {[1, 2, 3, 4].map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            </label>

            <label>
              In Mode
              <select
                value={inMode}
                onChange={(e) => setInMode(e.target.value)}
              >
                <option value="single">Single In</option>
                <option value="double">Double In</option>
                <option value="master">Master In</option>
              </select>
            </label>

            <label>
              Out Mode
              <select
                value={outMode}
                onChange={(e) => setOutMode(e.target.value)}
              >
                <option value="single">Single Out</option>
                <option value="double">Double Out</option>
                <option value="master">Master Out</option>
              </select>
            </label>

            <label>
              Legs zum Setgewinn
              <input
                type="number"
                min="1"
                value={legs}
                onChange={(e) => setLegs(Number(e.target.value))}
              />
            </label>

            <label>
              Sets zum Matchgewinn
              <input
                type="number"
                min="1"
                value={sets}
                onChange={(e) => setSets(Number(e.target.value))}
              />
            </label>
          </div>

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
                      setPlayerSelections((previous) => previous.map((id, i) => {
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

            {game && !game.training && (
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

      {screen === "x01" && game && !game.training && !showSetup && (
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

          {game.finished ? (
            <MatchSummary players={game.players} winnerId={game.winnerId} history={game.history} />
          ) : (
            <>
              <section
                className="players"
                style={{
                  gridTemplateColumns: `repeat(${Math.min(
                    game.players.length,
                    2
                  )}, minmax(0, 1fr))`,
                }}
              >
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

                      <div className="score">{player.remaining}</div>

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
                  <BoardResetButton apiConnected={apiConnected} />
                </div>

                <div className="darts">
                  {[0, 1, 2].map((index) => {
                    const thrown = game.currentVisit.darts[index];
                    const hint = checkoutRoute[index - game.currentVisit.darts.length];
                  const matchId = game.matchId;
                  if (thrown && matchId && !botTurn) {
                    return (
                      <button
                        className="dart dart-edit"
                        type="button"
                        key={index}
                        disabled={!apiConnected || savingCorrection}
                        onClick={() => editDart(matchId, game.history.length, index, thrown)}
                        aria-label={`Dart ${index + 1} korrigieren, ${dartName(thrown)}`}
                      >
                        <small>DART {index + 1}</small>
                        <strong>{dartName(thrown)}</strong>
                      </button>
                    );
                  }
                    return (
                      <div className="dart" key={index}>
                        <small>DART {index + 1}</small>
                        {thrown ? (
                          <strong>{dartName(thrown)}</strong>
                        ) : hint ? (
                          <strong className="checkout-hint" title="Checkout-Vorschlag">{dartName(hint)}</strong>
                        ) : (
                          <strong>–</strong>
                        )}
                      </div>
                    );
                  })}
                </div>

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
                  {botTurn
                    ? `${game.players[game.activePlayerIndex].name} spielt`
                    : game.currentVisit.bust
                      ? "BUST – Aufnahme beendet"
                      : game.currentVisit.checkout
                        ? "CHECKOUT – Bitte Darts entfernen"
                        : game.currentVisit.completed
                          ? "Bitte Darts entfernen"
                          : `${game.players[game.activePlayerIndex].name} ist am Zug`}
                </div>
              </section>
            </>
          )}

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

          {correctionEditor}

          <div className="actions">
            <button onClick={() => setShowSetup(true)}>
              Neues Spiel
            </button>
          </div>
        </>
      )}

      <footer>SCUFFED DARTS · LOCAL DEVELOPMENT · v0.1.0</footer>
    </main>
  );
}

export default App;
