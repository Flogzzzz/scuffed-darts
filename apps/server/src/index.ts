import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { processBoardUpdate } from "./services/game-integration";
import Fastify from "fastify";
import websocket from "@fastify/websocket";

import {
  startAutodartsPolling,
  type BoardUpdate,
} from "./adapters/autodarts-poller";

import { getAutodartsState } from "./adapters/autodarts";
import { gameRoutes } from "./routes/game-routes";
import { PlayerStore } from "./services/player-store";

const app = Fastify({ logger: true });
const dataDirectory = new URL("../../../data/", import.meta.url);
mkdirSync(dataDirectory, { recursive: true });
const playerStore = new PlayerStore(fileURLToPath(new URL("scuffed-darts.sqlite", dataDirectory)));
app.addHook("onClose", async () => playerStore.close());

let latestUpdate: BoardUpdate | null = null;

app.register(websocket);
app.register(gameRoutes, { playerStore });

app.get("/api/health", async () => {
  return {
    status: "online",
    application: "Scuffed Darts",
  };
});

app.get("/api/autodarts/state", async (request, reply) => {
  try {
    return await getAutodartsState();
  } catch {
    return reply.code(503).send({
      error: "Autodarts unavailable",
    });
  }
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

    startAutodartsPolling((update) => {
      latestUpdate = update;

      try {
        processBoardUpdate(update);
      } catch (error) {
        app.log.error(error, "Game integration error");
      }

      for (const client of app.websocketServer.clients) {
        if (client.readyState === 1) {
          client.send(JSON.stringify(update));
        }
      }
    });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
};

start();
