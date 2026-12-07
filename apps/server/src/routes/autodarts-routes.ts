import type { FastifyInstance } from "fastify";
import { getAutodartsState, getCalibratedBoardStream } from "../adapters/autodarts";
import { requestBoardControl } from "../services/game-integration";

export async function autodartsRoutes(app: FastifyInstance) {
  app.get("/api/autodarts/board-camera", async (_request, reply) => {
    const controller = new AbortController();
    reply.raw.once("close", () => controller.abort());
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const stream = await getCalibratedBoardStream(controller.signal);
      const type = stream.headers.get("content-type");
      if (!stream.ok || !type?.startsWith("multipart/x-mixed-replace;") || !stream.body) {
        controller.abort();
        return reply.code(503).send();
      }
      return reply.header("Cache-Control", "no-store").type(type).send(stream.body);
    } catch {
      return reply.code(503).send();
    } finally {
      clearTimeout(timeout);
    }
  });

  app.get("/api/autodarts/state", async (_request, reply) => {
    try {
      return await getAutodartsState();
    } catch {
      return reply.code(503).send({ error: "Autodarts unavailable" });
    }
  });

  app.post("/api/autodarts/reset", async (request, reply) => {
    try {
      await requestBoardControl("reset");
      return reply.code(204).send();
    } catch (error) {
      request.log.warn({ err: error }, "Autodarts konnte nicht zurückgesetzt werden");
      return reply.code(503).send({ error: "Autodarts konnte nicht zurückgesetzt werden. Prüfe den Board Manager." });
    }
  });

  app.post("/api/autodarts/start", async (request, reply) => {
    try {
      const started = await requestBoardControl("start");
      return started ? reply.code(204).send() : { alreadyRunning: true };
    } catch (error) {
      request.log.warn({ err: error }, "Autodarts konnte nicht gestartet werden");
      return reply.code(503).send({ error: "Autodarts konnte nicht gestartet werden. Prüfe den Board Manager." });
    }
  });

  app.post("/api/autodarts/stop", async (request, reply) => {
    try {
      await requestBoardControl("stop");
      return reply.code(204).send();
    } catch (error) {
      request.log.warn({ err: error }, "Autodarts konnte nicht gestoppt werden");
      return reply.code(503).send({ error: "Autodarts konnte nicht gestoppt werden. Prüfe den Board Manager." });
    }
  });
}
