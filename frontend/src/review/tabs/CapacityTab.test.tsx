import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { parseNotation } from "../../graph/notation";
import { defaultRunSettings } from "../../sim/runInputs";
import { solveCapacity } from "../studies";
import { CapacityTab } from "./CapacityTab";

vi.mock("../../sim/SimulationProvider", () => ({ useSimulation: () => ({ report: null, settings: defaultRunSettings() }) }));
vi.mock("../studies", async (original) => ({ ...(await original<typeof import("../studies")>()), solveCapacity: vi.fn() }));

it("keeps the answer on the component and target it was solved for", async () => {
  vi.mocked(solveCapacity).mockResolvedValue({ status: "unreachable", trials: [], load: { intervalMs: 10, requestedPerSecond: 100, ratePerSecond: 100, setAsideWorkloads: 0 } });
  render(<CapacityTab document={parseNotation("users -> checkout (service) -> billing (service)").graph} />);
  fireEvent.click(screen.getByTestId("solver-run"));
  const answer = await screen.findByTestId("solver-answer");
  expect(answer).toHaveTextContent("copies of checkout do not meet a p99 of 250 ms");

  fireEvent.change(screen.getByTestId("solver-node"), { target: { value: "billing" } });
  fireEvent.change(screen.getByTestId("solver-p99"), { target: { value: "90" } });
  expect(within(screen.getByTestId("solver-answer")).getByText(/copies of checkout do not meet a p99 of 250 ms/)).toBeInTheDocument();
});
