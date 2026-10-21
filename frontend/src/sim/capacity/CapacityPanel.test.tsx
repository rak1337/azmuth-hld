import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import recorded from "../fixtures/ui-004-example-capacity.json";
import { CapacityPanel, DEFAULT_CAPACITY_SETTINGS, type CapacitySettings } from "./CapacityPanel";
import type { CapacityRequest, CapacityResponse } from "../capacityTypes";
import { exampleGraph } from "../../graph/example";
import { defaultRunSettings, toCapacityRunInputs } from "../runInputs";

/**
 * The load-sweep panel, against the response the engine actually sent.
 *
 * `fixtures/ui-004-example-capacity.json` is a live `POST /graphs/capacity` on the example topology with
 * the defaults this panel ships. The assertions below are the engine's own numbers — 959 per-mille at
 * 144 000 requests an hour on `primary`, a ceiling at 189 completed, a projection that matched — so a
 * panel that invents or misplaces a figure fails here.
 */

const response = recorded as unknown as CapacityResponse;

/** The requests the panel sent, so a test can assert the body rather than only the rendering. */
const sent: CapacityRequest[] = [];

afterEach(() => {
  sent.length = 0;
  vi.restoreAllMocks();
});

function stubFetch(answer: unknown, status = 200): void {
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body ?? "{}")) as CapacityRequest);
      return Promise.resolve(new Response(JSON.stringify(answer), { status }));
    }),
  );
}

/** Renders the panel and asks for the sweep it ships with. */
async function runSweep(settings: CapacitySettings = DEFAULT_CAPACITY_SETTINGS) {
  render(
    <CapacityPanel
      document={exampleGraph()}
      runInputs={toCapacityRunInputs(defaultRunSettings())}
      settings={settings}
      onSettings={() => undefined}
    />,
  );
  fireEvent.click(screen.getByTestId("capacity-run"));
  await waitFor(() => {
    expect(screen.getByTestId("capacity-result")).toBeInTheDocument();
  });
}

describe("the load sweep panel", () => {
  it("sends the graph, the run inputs without an arrival interval, the sweep and the budgets", async () => {
    stubFetch(response);
    await runSweep();

    expect(sent).toHaveLength(1);
    const request = sent[0]!;
    expect(Object.keys(request).sort()).toEqual(["analysis", "graph", "run", "sweep"]);
    expect(request.graph.graph_id).toBe(exampleGraph().graph_id);
    expect(Object.keys(request.run)).not.toContain("arrival_interval_ms");
    expect(request.sweep).toEqual({
      kind: "range",
      start: { value: 10, unit: "per_second" },
      step: { value: 10, unit: "per_second" },
      count: 10,
    });
    expect(request.analysis).toEqual({
      utilisation_threshold_permille: 800,
      latency_budget_ms: 500,
      rejection_budget: 0,
      tolerance_permille: 50,
    });
  });

  it("reports where the system saturates, in the engine's own numbers", async () => {
    stubFetch(response);
    await runSweep();

    const saturation = screen.getByTestId("capacity-saturation-body").textContent ?? "";
    expect(saturation).toContain("primary");
    expect(saturation).toContain("959 ‰");
    expect(saturation).toContain("800 ‰");
    expect(saturation).toContain("144000 requests / hour");
    // The modelled knee is labelled as a modelled knee, not as a measurement.
    expect(screen.getByTestId("capacity-saturation").textContent).toContain("a modelled knee, not a measurement");

    expect(screen.getByTestId("capacity-throughput-body").textContent).toContain("189");
    expect(screen.getByTestId("capacity-summary").textContent).toBe("10 declared, 10 complete");
  });

  it("lists every swept load with the reported peak station", async () => {
    stubFetch(response);
    await runSweep();

    const points = within(screen.getByTestId("capacity-points")).getAllByRole("listitem");
    expect(points).toHaveLength(10);
    expect(points[0]!.textContent).toContain("108000 /h");
    expect(points[0]!.textContent).toContain("every 100 ms");
    expect(points[3]!.textContent).toContain("primary");
    expect(points[9]!.textContent).toContain("api");
  });

  it("shows what to change, with the derivation and the re-simulated projection", async () => {
    stubFetch(response);
    await runSweep();

    const guidance = screen.getByTestId("capacity-guidance");
    expect(guidance.textContent).toContain("primary");
    expect(guidance.textContent).toContain("990 ‰");
    const candidates = within(screen.getByTestId("capacity-candidates")).getAllByRole("listitem");
    expect(candidates).toHaveLength(response.result!.guidance.status === "derived" ? response.result!.guidance.candidates.length : 0);
    expect(screen.getByTestId("capacity-projection-0").textContent).toContain("492 ‰");
    expect(screen.getByTestId("capacity-projection-0").textContent).toContain("matched");
    // The recommended candidate is marked, and the reason is the engine's.
    expect(screen.getByTestId("capacity-guidance-reason").textContent).toContain("no capacity field");
  });

  it("renders a refusal as a refusal, with its cap, and no metrics", async () => {
    stubFetch({
      ...response,
      outcome: "refused",
      result: undefined,
      refusal: {
        code: "validator_rejected",
        message: "the document is not a valid System Graph",
        validator_errors: [{ code: "invalid_id", path: "/nodes/0/id" }],
      },
    });
    render(
      <CapacityPanel
        document={exampleGraph()}
        runInputs={toCapacityRunInputs(defaultRunSettings())}
        settings={DEFAULT_CAPACITY_SETTINGS}
        onSettings={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("capacity-run"));
    await waitFor(() => {
      expect(screen.getByTestId("capacity-refusal")).toBeInTheDocument();
    });
    expect(screen.getByTestId("capacity-refusal").textContent).toContain("The validator rejected the document");
    expect(screen.queryByTestId("capacity-result")).toBeNull();
    expect(screen.queryByTestId("capacity-points")).toBeNull();
  });

  it("keeps an unreachable service apart from a refusal", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("connection refused"))));
    render(
      <CapacityPanel
        document={exampleGraph()}
        runInputs={toCapacityRunInputs(defaultRunSettings())}
        settings={DEFAULT_CAPACITY_SETTINGS}
        onSettings={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("capacity-run"));
    await waitFor(() => {
      expect(screen.getByTestId("capacity-unreachable")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("capacity-refusal")).toBeNull();
    expect(screen.queryByTestId("capacity-result")).toBeNull();
  });

  it("asks for nothing until the user asks", () => {
    stubFetch(response);
    render(
      <CapacityPanel
        document={exampleGraph()}
        runInputs={toCapacityRunInputs(defaultRunSettings())}
        settings={DEFAULT_CAPACITY_SETTINGS}
        onSettings={() => undefined}
      />,
    );
    expect(sent).toHaveLength(0);
    expect(screen.queryByTestId("capacity-result")).toBeNull();
  });
});
