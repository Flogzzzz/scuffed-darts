import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { boardControlStatus, processBoardUpdate, requestBoardControl } from "./services/game-integration";
import Fastify from "fastify";
import websocket from "@fastify/websocket";

import {
  startAutodartsPolling,
  type BoardUpdate,
} from "./adapters/autodarts-poller";

import { autodartsRoutes } from "./routes/autodarts-routes";
import { callerRoutes } from "./routes/caller-routes";
import { gameRoutes } from "./routes/game-routes";
import { PlayerStore } from "./services/player-store";
import { loadBotDefinitions } from "./services/bot-player";
import { playBotStep } from "./services/game-service";

const app = Fastify({ logger: true });
const dataDirectory = new URL("../../../data/", import.meta.url);
const bots = loadBotDefinitions(new URL("bots.json", dataDirectory));
mkdirSync(dataDirectory, { recursive: true });
const playerStore = new PlayerStore(fileURLToPath(new URL("scuffed-darts.sqlite", dataDirectory)));
app.addHook("onClose", async () => playerStore.close());

let latestUpdate: (BoardUpdate & { control: ReturnType<typeof boardControlStatus> }) | null = null;

app.register(websocket);
app.register(gameRoutes, {
  playerStore,
  bots,
  onGameStarted: () => {
    void requestBoardControl("prepare").catch((error) => {
      app.log.warn({ err: error }, "Autodarts konnte beim Spielstart nicht vorbereitet werden");
    });
  },
});
app.register(autodartsRoutes);
app.register(callerRoutes);

app.get("/api/health", async () => {
  return {
    status: "online",
    application: "Scuffed Darts",
  };
});

app.register(async function (app) {
  app.get("/ws", { websocket: true }, (socket) => {
    if (latestUpdate) {
      socket.send(JSON.stringify(latestUpdate));
    }
  });
});

const start = async () => {
  try {
    await app.listen({
      port: 3000,
      host: "127.0.0.1",
    });

    const botTimer = setInterval(() => {
      try {
        playBotStep();
      } catch (error) {
        app.log.error(error, "Bot-Spielzug fehlgeschlagen");
      }
    }, 650);
    botTimer.unref();

    startAutodartsPolling((update) => {
      try {
        processBoardUpdate(update);
      } catch (error) {
        app.log.error(error, "Game integration error");
      }
      latestUpdate = { ...update, control: boardControlStatus() };

      for (const client of app.websocketServer.clients) {
        if (client.readyState === 1) {
          client.send(JSON.stringify(latestUpdate));
        }
      }
    });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
};

start();
