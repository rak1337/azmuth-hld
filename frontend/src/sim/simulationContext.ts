import { createContext } from "react";
import type { SimulationContextValue, SimulationFrameValue } from "./SimulationProvider";

// Keep provider and consumers on one context when implementation modules hot reload.
export const SimulationContext = createContext<SimulationContextValue | null>(null);
/** The playhead and what is derived from it; it changes on every animation frame while a run plays. */
export const SimulationFrameContext = createContext<SimulationFrameValue | null>(null);
