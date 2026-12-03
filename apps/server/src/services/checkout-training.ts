import { X01Engine } from "@scuffed-darts/game-engine";

export function checkoutTrainingEngine(startScore: number) {
  return new X01Engine({
    startScore,
    inMode: "single",
    outMode: "double",
    players: ["Training"],
    legsToWinSet: 1,
    setsToWinMatch: 1,
  });
}
