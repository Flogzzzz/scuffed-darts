import { createContext, type ReactNode } from "react";
import type { DartHit } from "./dartboard";

export type RenderCorrectionBoard = (selection: DartHit | null, onSelect: (dart: DartHit) => void) => ReactNode;

export const DartCorrectionContext = createContext<((board?: RenderCorrectionBoard) => ReactNode) | null>(null);
