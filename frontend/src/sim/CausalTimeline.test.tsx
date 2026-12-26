import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { CausalTimeline } from "./CausalTimeline";
import { buildFrameIndex } from "./frame";
import recorded from "./fixtures/ui-002-example-simulate.json";
import type { SimulationResponse } from "./types";

const report = (recorded as unknown as SimulationResponse).result!;
let simulation: Record<string, unknown>;
vi.mock("./SimulationProvider", () => ({ useSimulation: () => simulation, useSimulationFrame: () => ({ frame: null }) }));
afterEach(() => vi.unstubAllGlobals());

it("measures its host when the first run arrives after it was opened", () => {
  const observed: Element[] = [];
  vi.stubGlobal("ResizeObserver", class { observe(host: Element) { observed.push(host); } disconnect() { /* nothing held */ } });
  simulation = { report: null, frameIndex: null, state: { selectedSequence: null } };
  const view = render(<CausalTimeline />);
  expect(observed).toEqual([]);
  simulation = { ...simulation, report, frameIndex: buildFrameIndex(report) };
  view.rerender(<CausalTimeline />);
  expect(observed).toEqual([screen.getByTestId("timeline-host")]);
});
