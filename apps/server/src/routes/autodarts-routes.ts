import type { FastifyInstance } from "fastify";
import { getAutodartsState } from "../adapters/autodarts";
import { requestBoardReset } from "../services/game-integration";

export async function autodartsRoutes(app: FastifyInstance) {
  app.get("/api/autodarts/state", async (_request, reply) => {
    try {
      return await getAutodartsState();
    } catch {
      return reply.code(503).send({ error: "Autodarts unavailable" });
    }
  });

  app.post("/api/autodarts/reset", async (request, reply) => {
    try {
      await requestBoardReset();
      return reply.code(204).send();
    } catch (error) {
      request.log.warn({ err: error }, "Autodarts konnte nicht zurückgesetzt werden");
      return reply.code(503).send({ error: "Autodarts konnte nicht zurückgesetzt werden. Prüfe den Board Manager." });
    }
  });
}
