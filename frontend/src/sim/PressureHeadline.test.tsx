import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { PressureHeadline } from "./PressureHeadline";
import recorded from "./fixtures/ui-002-example-simulate.json";
import { defaultRunSettings, type RunSettings } from "./runInputs";
import type { SimulationResponse } from "./types";

let settings: RunSettings;
vi.mock("./SimulationProvider", () => ({
  useSimulation: () => ({ report: (recorded as unknown as SimulationResponse).result, frameIndex: null, capacity: null, capacityPhase: "idle", runSweep: () => undefined, state: { phase: "completed" }, settings }),
  useSimulationFrame: () => ({ frame: null }),
}));

it("says which of the run's traffic settings the sweep leaves out", () => {
  settings = defaultRunSettings();
  const view = render(<PressureHeadline />);
  expect(screen.queryByTestId("sweep-leaves-out")).toBeNull();
  settings = { ...settings, arrivalProcess: "random", slowTail: { permille: 100, factor: 5 } };
  view.rerender(<PressureHeadline />);
  expect(screen.getByTestId("sweep-leaves-out")).toHaveTextContent("The load sweep leaves out this run's random arrivals and slow tail, so its figures can differ from the run.");
});
