import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";

import { parseNotation } from "../../graph/notation";
import { defaultRunSettings } from "../../sim/runInputs";
import { solveCapacity } from "../studies";
import { CapacityTab } from "./CapacityTab";
import { NumberInput } from "./shared";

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

it("lets a number be typed through values below the field's minimum", () => {
  const committed: (number | null)[] = [];
  function Field() {
    const [settings, setSettings] = useState<{ readonly factor: number }>({ factor: 10 });
    return <NumberInput label="Slowdown" min={2} value={settings.factor} testId="factor" onChange={(factor) => { committed.push(factor); if (factor !== null) setSettings({ factor }); }} />;
  }
  render(<Field />);
  const input = screen.getByTestId<HTMLInputElement>("factor");
  fireEvent.change(input, { target: { value: "1" } });
  expect(input.value).toBe("1");
  expect(committed).toEqual([]);
  fireEvent.change(input, { target: { value: "15" } });
  expect(input.value).toBe("15");
  expect(committed).toEqual([15]);
  // An entry that never became valid goes back to the value in force.
  fireEvent.change(input, { target: { value: "0" } });
  fireEvent.blur(input);
  expect(input.value).toBe("15");
});
