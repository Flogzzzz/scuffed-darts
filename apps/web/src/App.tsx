import { useEffect, useState } from "react";
import "./App.css";

interface Dart {
  segment: number;
  multiplier: number;
}

interface Player {
  id: number;
  name: string;
  remaining: number;
  legs: number;
  sets: number;
  statistics: {
    dartsThrown: number;
    pointsScored: number;
    first9Darts: number;
    first9Points: number;
    checkoutAttempts: number;
    checkoutsHit: number;
  };
}

interface GameState {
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
}

interface BoardUpdate {
  connected: boolean;
  status: string;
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

type Screen = "menu" | "x01" | "players" | "statistics";

function dartName(dart: Dart) {
  if (dart.multiplier === 0) return "MISS";

  if (dart.segment === 25) {
    return dart.multiplier === 2 ? "DB" : "SB";
  }

  const prefix =
    dart.multiplier === 3
      ? "T"
      : dart.multiplier === 2
        ? "D"
        : "S";

  return `${prefix}${dart.segment}`;
}

function App() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [game, setGame] = useState<GameState | null>(null);
  const [board, setBoard] = useState<BoardUpdate | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [apiConnected, setApiConnected] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [error, setError] = useState("");
  const [localPlayers, setLocalPlayers] = useState<LocalPlayer[]>([]);
  const [profileIds, setProfileIds] = useState<(string | null)[]>([null, null, null, null]);
  const [profileName, setProfileName] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileLoadError, setProfileLoadError] = useState("");
  const [creatingProfile, setCreatingProfile] = useState(false);
  const [profileListRevision, setProfileListRevision] = useState(0);
  const setupOpen = screen === "x01" && (!game || showSetup);
  const profilesOpen = screen === "players" || screen === "statistics";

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
    if ((!setupOpen && !profilesOpen) || !apiConnected) return;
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
  }, [setupOpen, profilesOpen, screen, apiConnected, profileListRevision]);

  useEffect(() => {
    const protocol =
      window.location.protocol === "https:" ? "wss" : "ws";

    const socket = new WebSocket(
      `${protocol}://${window.location.host}/ws`
    );

    socket.onopen = () => setWsConnected(true);

    socket.onclose = () => {
      setWsConnected(false);
      setBoard(null);
    };

    socket.onerror = () => setWsConnected(false);

    socket.onmessage = (event) => {
      setBoard(JSON.parse(event.data));
    };

    return () => socket.close();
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
          setGame(data);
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
    setError("");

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
          localPlayerIds: profileIds.slice(0, playerCount),
          legsToWinSet: legs,
          setsToWinMatch: sets,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Spielstart fehlgeschlagen");
      }

      setGame(data);
      setShowSetup(false);
    } catch (error) {
      setError((error as Error).message);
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

  const winner = game?.players.find(
    (player) => player.id === game.winnerId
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

          <div
            className={
              wsConnected && board?.connected
                ? "online"
                : "offline"
            }
          >
            ● Board{" "}
            {wsConnected && board?.connected
              ? "online"
              : "offline"}
          </div>
        </div>
      </header>

      {screen !== "menu" && (
        <nav className="menu-nav" aria-label="Navigation">
          <button type="button" onClick={() => setScreen("menu")}>
            ← Hauptmenü
          </button>
        </nav>
      )}

      {screen === "menu" && (
        <nav className="menu-tiles" aria-label="Hauptmenü">
          <button
            type="button"
            className="menu-tile menu-tile-primary"
            onClick={() => {
              setShowSetup(game?.finished ?? false);
              setScreen("x01");
            }}
          >
            <strong>X01</strong>
            <span>{game && !game.finished ? "Laufendes Match öffnen" : "301, 501, 701 oder 901 spielen"}</span>
          </button>
          <button type="button" className="menu-tile" onClick={() => setScreen("players")}>
            <strong>Spieler</strong>
            <span>Lokale Spielerprofile anlegen</span>
          </button>
          <button type="button" className="menu-tile" onClick={() => setScreen("statistics")}>
            <strong>Statistiken</strong>
            <span>Matchstatistiken pro Spieler</span>
          </button>
          <div className="menu-tile menu-tile-placeholder">
            <strong>Training</strong>
            <span>Geplant</span>
          </div>
        </nav>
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

          <div className="setup-grid">
            {names.slice(0, playerCount).map((name, index) => (
              <div className="player-slot" key={index}>
                <label>
                  Spieler {index + 1}
                  <select
                    value={profileIds[index] ?? ""}
                    onChange={(event) => {
                      const selected = event.target.value || null;
                      setProfileIds((previous) => previous.map((id, i) => {
                        if (i === index) return selected;
                        return id === selected ? null : id;
                      }));
                    }}
                  >
                    <option value="">Gast</option>
                    {localPlayers.map((player) => (
                      <option
                        key={player.id}
                        value={player.id}
                        disabled={profileIds.slice(0, playerCount).some((id, i) => i !== index && id === player.id)}
                      >
                        {player.name}
                      </option>
                    ))}
                  </select>
                </label>
                {!profileIds[index] && (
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

            {game && (
              <button onClick={() => setShowSetup(false)}>
                Zurück
              </button>
            )}
          </div>
        </section>
      )}

      {profilesOpen && (
        <section className="setup panel" aria-labelledby="profiles-heading">
          <h2 id="profiles-heading">
            {screen === "statistics" ? "Statistiken" : "Spieler"}
          </h2>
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
                  <strong>{player.name}</strong>
                  {screen === "statistics" && (
                    <>
                      <span>{player.matches} Matches · {player.wins} Siege</span>
                      <span>
                        3-Dart-Average {player.threeDartAverage.toFixed(2)} · First 9 {player.first9Average.toFixed(2)} · Checkout {player.checkoutPercentage.toFixed(1)}%
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {screen === "x01" && game && !showSetup && (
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
              const active =
                index === game.activePlayerIndex && !game.finished;

              const stats = player.statistics;

              const average = stats.dartsThrown
                ? (stats.pointsScored / stats.dartsThrown) * 3
                : 0;

              const first9 = stats.first9Darts
                ? (stats.first9Points / stats.first9Darts) * 3
                : 0;

              const checkoutPercentage = stats.checkoutAttempts
                ? (stats.checkoutsHit / stats.checkoutAttempts) * 100
                : 0;

              return (
                <article
                  key={player.id}
                  className={`player panel ${active ? "active" : ""}`}
                >
                  <div className="player-header">
                    <h2>{player.name}</h2>
                    {active && <span>AM ZUG</span>}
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
            <h3>Aktuelle Aufnahme</h3>

            <div className="darts">
              {[0, 1, 2].map((index) => (
                <div className="dart" key={index}>
                  <small>DART {index + 1}</small>
                  <strong>
                    {game.currentVisit.darts[index]
                      ? dartName(game.currentVisit.darts[index])
                      : "–"}
                  </strong>
                </div>
              ))}
            </div>

            <div className="visit-total">
              <span>Aufnahmepunkte</span>
              <strong>{game.currentVisit.total}</strong>
            </div>

            {apiConnected && !!game.checkouts?.length && (
              <div className="checkout-routes">
                <h4>Checkout-Empfehlungen</h4>
                <ul>
                  {game.checkouts.map((route) => {
                    const label = route.map(dartName).join(" → ");
                    return <li key={label}>{label}</li>;
                  })}
                </ul>
              </div>
            )}

            <div
              className={`status ${
                game.currentVisit.bust ? "warning" : ""
              }`}
            >
              {game.finished
                ? `${winner?.name ?? "Spieler"} gewinnt!`
                : game.currentVisit.bust
                  ? "BUST – Bitte Darts entfernen"
                  : game.currentVisit.checkout
                    ? "CHECKOUT – Bitte Darts entfernen"
                    : game.currentVisit.completed
                      ? "Bitte Darts entfernen"
                      : `${game.players[game.activePlayerIndex].name} ist am Zug`}
            </div>
          </section>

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
