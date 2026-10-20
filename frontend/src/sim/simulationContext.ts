import { createContext } from "react";
import type { SimulationContextValue } from "./SimulationProvider";

// Keep provider and consumers on one context when implementation modules hot reload.
export const SimulationContext = createContext<SimulationContextValue | null>(null);
