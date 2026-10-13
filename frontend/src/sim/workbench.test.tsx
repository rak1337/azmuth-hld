/**
 * The surface, driven the way a person drives it.
 *
 * These are the acceptance criteria that only exist in the browser: that playback works while a run is
 * loaded, that none of it re-enters the engine, that editing an input re-runs without a page load and
 * shows the difference between the two reports, and that each refusal class renders its own reason
 * instead of an empty success.
 *
 * The engine is replaced by a `fetch` that answers with the response recorded from a live
 * `POST /graphs/simulate`, so every figure asserted here is one the engine actually produced.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import recorded from "./fixtures/ui-002-example-simulate.json";
import type { SimulationResponse } from "./types";

const response = recorded as unknown as SimulationResponse;

/** One recorded call to the simulate route, with the body it carried. */
interface SimulateCall {
  readonly run: Record<string, unknown>;
}

/** What the surface asked the engine for, in order. */
let simulateCalls: SimulateCall[] = [];
/** What the mock should answer with next; `null` means the service is unreachable. */
let nextAnswer: SimulationResponse | null = response;

/** Installs the two routes the surface uses. Returns nothing; read `simulateCalls` instead. */
function installEngine(): void {
  simulateCalls = [];
  nextAnswer = response;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/graphs/validate")) {
      const submitted = JSON.parse(String(init?.body ?? "{}")) as { schema_version: string };
      return Promise.resolve(
        new Response(
          JSON.stringify({
            report_version: "0.1.0",
            contract_version_seen: submitted.schema_version,
            outcome: "valid",
            errors: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    }
    if (url.includes("/graphs/simulate")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { run: Record<string, unknown> };
      simulateCalls.push({ run: body.run });
      if (nextAnswer === null) {
        return Promise.reject(new Error("Failed to fetch"));
      }
      return Promise.resolve(
        new Response(JSON.stringify(nextAnswer), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    }
    return Promise.reject(new Error(`unexpected request: ${url}`));
  });
}

/** The canvas card for a component. The command palette can render the same label, so scope to the canvas. */
function canvasNode(label: string): Element {
  const canvas = document.querySelector(".react-flow");
  if (canvas === null) {
    throw new Error("the canvas is not mounted");
  }
  const card = [...canvas.querySelectorAll(".react-flow__node")].find((node) =>
    node.textContent?.includes(label),
  );
  if (card === undefined) {
    throw new Error(`no canvas card for ${label}`);
  }
  return card;
}

/** Renders the workbench and loads the example, which is the document a run is shown on. */
async function loadExample(): Promise<void> {
  render(<App />);
  fireEvent.click(screen.getByTestId("load-example"));
  fireEvent.click(screen.getByRole("button", { name: /Web service example/ }));
  fireEvent.click(screen.getByTestId("view-simulate"));
  fireEvent.click(screen.getByTestId("lens-trace"));
  await waitFor(() => {
    expect(screen.getByText("8 components")).toBeInTheDocument();
  });
}

/** Waits for a completed run to be on the surface. */
async function waitForRun(): Promise<void> {
  await waitFor(
    () => {
      expect(screen.getByTestId("overlay-run-badge")).toBeInTheDocument();
    },
    { timeout: 5000 },
  );
}

/**
 * Opens the run panel.
 *
 * It is a drawer rather than a permanent rail — the design cuts five regions to two — so every assertion
 * about the engine's own figures opens it first, exactly as a reader does from the bar.
 */
function openRunPanel(): void {
  fireEvent.click(screen.getByTestId("open-run"));
}

/** Opens the causal timeline drawer, which is now an on-demand view rather than a region. */
function openTimeline(): void {
  fireEvent.click(screen.getByTestId("open-palette"));
  fireEvent.click(screen.getByTestId("command-timeline"));
}


beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  installEngine();
  vi.useRealTimers();
});

describe("the empty state", () => {
  it("is a genuine empty state with a run affordance, and runs nothing", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("view-simulate"));
  fireEvent.click(screen.getByTestId("lens-trace"));
    // Criterion 10: an empty document is not a paragraph about future work.
    expect(screen.getByRole("heading", { name: "Choose a system to simulate." })).toBeInTheDocument();
    expect(screen.getByTestId("run-simulation")).toBeDisabled();
    expect(screen.getByTestId("transport-note").textContent).toContain("No run yet");
    expect(simulateCalls.length).toBe(0);
    expect(screen.queryByTestId("traffic-canvas")).toBeNull();
    expect(screen.queryByTestId("timeline")).toBeNull();
  });
});

describe("a run on the example graph", () => {
  it("renders metrics, animated traffic and the engine's own bottleneck", async () => {
    await loadExample();
    await waitForRun();
    openRunPanel();

    // Criterion 1: the bottleneck card names the station the engine reported.
    expect(screen.getByTestId("bottleneck-station").textContent).toBe("primary");
    expect(screen.getByTestId("bottleneck-metric").textContent).toContain("969 per-mille");
    // The engine's own aggregate, not a frame-derived value.
    expect(screen.getByTestId("run-e2e-median").textContent).toContain("51 ms over 137 journeys");
    expect(screen.getByTestId("run-ingress").textContent).toBe("cdn, lb, worker");
    expect(screen.getByTestId("run-stop").textContent).toBe("duration_reached");
    expect(screen.getByTestId("transport-window").textContent).toContain("covered 1000 ms · 1851 events");
    // The canvas overlay is one drawing surface, not a node per event.
    expect(screen.getByTestId("traffic-canvas")).toBeInTheDocument();
    // Node cards carry the interior as numbers as well as colour: the same reported station state the
    // drill-down reports, read from the frame and the report rather than from the node list.
    fireEvent.change(screen.getByTestId("transport-scrubber"), { target: { value: "500" } });
    const primary = canvasNode("Primary database") as HTMLElement;
    expect(within(primary).queryByTestId("interior-family")).toBeNull();
    fireEvent.click(primary);
    const detail = screen.getByRole("region", { name: "Component interior" });
    expect(within(detail).getByTestId("interior-family").textContent).toBe("Durable state");
    expect(within(detail).getByTestId("interior-figure-waiting").textContent).toBe("4");
    expect(within(detail).getByTestId("interior-figure-in_service").textContent).toBe("1");
    expect(within(detail).getByTestId("interior-figure-utilisation").textContent).toBe("969 ‰");
    // And the quantities the engine does not report say so, rather than drawing a gauge.
    expect(within(detail).getByTestId("interior-not-modelled").textContent).toContain("not modelled");
    expect(within(detail).getByTestId("interior-not-modelled-replication_lag")).toHaveAttribute(
      "title",
      "database internals and replication lag are not modelled",
    );
  });

  it("shows the requests the trace reports inside a station, opened from the canvas", async () => {
    await loadExample();
    await waitForRun();
    fireEvent.change(screen.getByTestId("transport-scrubber"), { target: { value: "500" } });

    fireEvent.click(canvasNode("Primary database"));
    await waitFor(() => {
      expect(screen.getByTestId("drill-panel")).toBeInTheDocument();
    });
    expect(screen.getByTestId("drill-panel").getAttribute("data-station")).toBe("primary");
    expect(screen.getByTestId("drill-totals").textContent).toContain("969 ms");
    expect(screen.getByTestId("drill-latency").textContent).toContain("32");
    expect(screen.getByTestId("drill-bucket-table").querySelectorAll("tbody tr").length).toBe(10);
    // The list at this position: four waiting requests and the one being served.
    const rows = screen.getByTestId("drill-inside").querySelectorAll("tbody tr");
    expect(rows.length).toBe(5);
    expect(screen.getByTestId("drill-live-queue").textContent).toContain("queue 4");
  });

  it("follows one request end to end and sums its hops against the reported latency", async () => {
    await loadExample();
    await waitForRun();
    fireEvent.change(screen.getByTestId("transport-scrubber"), { target: { value: "500" } });
    fireEvent.click(canvasNode("Primary database"));
    await waitFor(() => {
      expect(screen.getByTestId("drill-panel")).toBeInTheDocument();
    });

    // Nothing is followed until a reader picks a request, and the panel says how to.
    expect(screen.getByTestId("drill-path-hint")).toBeInTheDocument();

    /*
     * Follow a request that the trace reports to its end. The requests inside a station at one instant
     * are a mix, so the test walks the buttons until it finds one whose journey the trace finished; the
     * assertion is about the sum, not about which request happened to be picked.
     */
    const follows = screen.getByTestId("drill-inside").querySelectorAll("tbody tr th button");
    expect(follows.length).toBeGreaterThan(0);
    let matched = false;
    for (const button of follows) {
      fireEvent.click(button);
      const total = screen.getByTestId("drill-path-total").textContent ?? "";
      const visits = screen.getByTestId("drill-path").querySelectorAll('[data-testid^="drill-path-visit-"]');
      expect(visits.length).toBeGreaterThan(0);
      if (total.includes("reported end to end")) {
        // The sum of the visits is the trace's own end-to-end latency, and the panel says so.
        expect(total).toContain("the sum matches the reported latency");
        const hops = /(\d+) hop\(s\) summing to (\d+) ms · reported end to end (\d+) ms/.exec(total);
        expect(hops).not.toBeNull();
        expect(hops?.[2]).toBe(hops?.[3]);
        matched = true;
        break;
      }
      expect(total).toContain("the trace reports no end-to-end latency for this request");
    }
    expect(matched, "the example must contain at least one request the trace carries to its end").toBe(true);
  });
});

describe("playback is UI state", () => {
  it("scrubs, pauses and steps without ever issuing a new simulation request", async () => {
    await loadExample();
    await waitForRun();
    expect(simulateCalls.length).toBe(1);

    // Criterion 5: every transport action moves the playhead and nothing else.
    fireEvent.change(screen.getByTestId("transport-scrubber"), { target: { value: "750" } });
    expect(screen.getByTestId("transport-time").textContent).toBe("750 ms");
    fireEvent.change(screen.getByTestId("transport-scrubber"), { target: { value: "100" } });
    expect(screen.getByTestId("transport-time").textContent).toBe("100 ms");
    fireEvent.click(screen.getByTestId("transport-step"));
    expect(screen.getByTestId("transport-time").textContent).not.toBe("100 ms");
    fireEvent.click(screen.getByTestId("transport-step-back"));
    fireEvent.click(screen.getByTestId("transport-play"));
    fireEvent.click(screen.getByTestId("transport-play"));
    fireEvent.change(screen.getByLabelText("Playback speed"), { target: { value: "8" } });
    fireEvent.click(screen.getByTestId("transport-loop"));
    fireEvent.click(screen.getByTestId("transport-next-saturation"));
    openTimeline();
    openTimeline();

    expect(simulateCalls.length).toBe(1);
  });

  it("scrubbing to a position twice renders exactly the same canvas state", async () => {
    await loadExample();
    await waitForRun();

    const canvasState = () => `${canvasNode("Primary database").textContent ?? ""}|${canvasNode("Session cache").textContent ?? ""}`;

    fireEvent.change(screen.getByTestId("transport-scrubber"), { target: { value: "620" } });
    const first = canvasState();
    fireEvent.change(screen.getByTestId("transport-scrubber"), { target: { value: "10" } });
    fireEvent.change(screen.getByTestId("transport-scrubber"), { target: { value: "620" } });
    // Criterion 2, at the DOM: the same position renders the same frame however it was reached.
    expect(canvasState()).toBe(first);
    expect(simulateCalls.length).toBe(1);
  });

  it("leaves native range navigation to the control while retaining background playback keys", async () => {
    await loadExample();
    await waitForRun();
    const range = screen.getByTestId("transport-scrubber");
    fireEvent.change(range, { target: { value: "500" } });
    const before = screen.getByTestId("transport-time").textContent;
    for (const key of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]) {
      // jsdom does not implement native slider movement; prove the app allows the default action.
      expect(fireEvent.keyDown(range, { key, cancelable: true })).toBe(true);
      expect(screen.getByTestId("transport-time").textContent).toBe(before);
    }
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(screen.getByTestId("transport-time").textContent).not.toBe(before);
  });

  it("jumps to the next rejection only where the trace reports one", async () => {
    await loadExample();
    await waitForRun();
    // The example run rejects nothing, so the control is disabled rather than jumping to a fiction.
    expect(screen.getByTestId("transport-next-rejection")).toBeDisabled();
  });
});

describe("live re-run", () => {
  it("re-runs on an input change and shows the difference between the two reports", async () => {
    await loadExample();
    await waitForRun();
    openRunPanel();
    expect(simulateCalls.length).toBe(1);
    expect(screen.getByTestId("bottleneck-delta").textContent).toContain("No previous run");

    // The second report is the recorded one with two figures moved, so the engine's own bottleneck
    // moves from `primary` to `api` and the delta is a subtraction of two engine figures.
    const second: SimulationResponse = JSON.parse(JSON.stringify(response)) as SimulationResponse;
    if (second.result !== undefined) {
      // A mutable copy is needed because the wire types are read-only; the JSON round-trip is the copy.
      const stations = second.result.stations as unknown as {
        station_id: string;
        utilisation_permille: number | null;
      }[];
      const set = (id: string, value: number) => {
        const station = stations.find((candidate) => candidate.station_id === id);
        if (station !== undefined) {
          station.utilisation_permille = value;
        }
      };
      set("primary", 500);
      set("api", 800);
    }
    nextAnswer = second;

    fireEvent.change(screen.getByTestId("run-arrival-interval"), { target: { value: "40" } });

    await waitFor(
      () => {
        expect(simulateCalls.length).toBe(2);
      },
      { timeout: 5000 },
    );
    // Criterion 4: the second request carried the edited input, with no page load.
    expect(simulateCalls[1]?.run["arrival_interval_ms"]).toBe(40);
    await waitFor(() => {
      expect(screen.getByTestId("bottleneck-station").textContent).toBe("api");
    });
    expect(screen.getByTestId("bottleneck-delta").textContent).toContain("previous run primary 969 ‰ → 800 ‰");
    expect(screen.getByTestId("bottleneck-delta").textContent).toContain("-169");
    void 0;
    expect(screen.getByTestId("run-count").textContent).toContain("2");
  });

  it("stops offering a run while the document has no components", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("view-simulate"));
  fireEvent.click(screen.getByTestId("lens-trace"));
    // The document is empty, so the run affordance exists but the surface never ran anything.
    expect(simulateCalls.length).toBe(0);
    expect(screen.getByTestId("run-simulation")).toBeDisabled();
  });
});

describe("refusals and failure classes", () => {
  it("renders the engine's own refusal, with its code, field and cap", async () => {
    nextAnswer = {
      ...response,
      outcome: "refused",
      result: undefined,
      refusal: {
        code: "arrivals_over_limit",
        message: "arrival_interval_ms exceeds the declared transport limit of 1000000",
        field: "arrival_interval_ms",
        cap: "scheduled_arrivals",
        limit: 1_000_000,
        observed: 2_000_000,
      },
    } as unknown as SimulationResponse;

    await loadExample();
    await waitFor(() => {
      expect(screen.getByTestId("failure-code")).toBeInTheDocument();
    });
    expect(screen.getByTestId("failure-message").textContent).toBe(
      "arrival_interval_ms exceeds the declared transport limit of 1000000",
    );
    expect(screen.getByTestId("failure-code").textContent).toContain("arrivals_over_limit");
    expect(screen.getByTestId("failure-code").textContent).toContain("arrival_interval_ms");
    expect(screen.getByTestId("failure-cap").textContent).toContain("scheduled_arrivals allows 1000000");
    // A refusal is never an empty success: no metrics, no timeline, no canvas traffic.
    expect(screen.queryByTestId("bottleneck-station")).toBeNull();
    expect(screen.queryByTestId("timeline")).toBeNull();
    expect(screen.queryByTestId("traffic-canvas")).toBeNull();
  });

  it("renders a validator refusal with every path the engine reported", async () => {
    nextAnswer = {
      ...response,
      outcome: "refused",
      result: undefined,
      refusal: {
        code: "validator_rejected",
        message: "the authoritative validator rejected the graph (1 failure(s))",
        validator_errors: [{ code: "DanglingEdge", path: "/edges/0/target" }],
      },
    } as unknown as SimulationResponse;

    await loadExample();
    await waitFor(() => {
      expect(screen.getByTestId("failure-validator")).toBeInTheDocument();
    });
    expect(screen.getByTestId("failure-validator").textContent).toContain("DanglingEdge");
    expect(screen.getByTestId("failure-validator").textContent).toContain("/edges/0/target");
  });

  it("says the service did not answer rather than reporting an empty run", async () => {
    nextAnswer = null;
    await loadExample();
    await waitFor(() => {
      expect(screen.getByTestId("failure-unreachable")).toBeInTheDocument();
    });
    expect(screen.getByTestId("sim-overlay").getAttribute("data-phase")).toBe("unreachable");
    expect(screen.queryByTestId("bottleneck-station")).toBeNull();
  });
});

describe("truncation and buckets", () => {
  it("labels a truncated trace everywhere it is rendered and clamps playback to what exists", async () => {
    const truncated: SimulationResponse = JSON.parse(JSON.stringify(response)) as SimulationResponse;
    if (truncated.result !== undefined) {
      const result = truncated.result;
      (result as { truncation: unknown }).truncation = {
        truncated: true,
        kept: result.trace.length,
        dropped: 400,
        total: result.trace.length + 400,
        first_retained_sequence: result.trace[0]?.sequence ?? 0,
        last_retained_sequence: result.trace[result.trace.length - 1]?.sequence ?? 0,
      };
      (truncated as { caps_applied: unknown }).caps_applied = [
        { cap: "retained_trace_events", limit: result.trace.length, observed: result.trace.length + 400 },
      ];
    }
    nextAnswer = truncated;

    await loadExample();
    await waitForRun();
    expect(screen.getByTestId("overlay-truncated").textContent).toContain("trace truncated");
    expect(screen.getByTestId("transport-window").textContent).toContain("(truncated)");
    openTimeline();
    await waitFor(() => {
      expect(screen.getByTestId("timeline-truncation")).toBeInTheDocument();
    });
    expect(screen.getByTestId("timeline-truncation").textContent).toContain("400 of 2251");

    // A frame-derived figure is labelled a lower bound rather than presented as a total.
    fireEvent.click(canvasNode("Primary database"));
    await waitFor(() => {
      expect(screen.getByTestId("drill-lower-bound")).toBeInTheDocument();
    });
  });

  it("renders a cancelled run as cancelled, never as a completed window", async () => {
    const cancelled: SimulationResponse = JSON.parse(JSON.stringify(response)) as SimulationResponse;
    if (cancelled.result !== undefined) {
      (cancelled.result as { stop: unknown }).stop = "cancelled";
      (cancelled.result as { covered_ms: number }).covered_ms = 250;
    }
    nextAnswer = cancelled;

    await loadExample();
    await waitForRun();
    openRunPanel();
    expect(screen.getByTestId("run-stop").textContent).toContain("cancelled");
    expect(screen.getByTestId("run-cancelled").textContent).toContain("covers only the simulated time");
    // Playback is bounded by what the engine actually covered, not by the declared duration.
    expect(screen.getByTestId("transport-scrubber").getAttribute("max")).toBe("250");
  });

  it("renders the engine's bucketed series as buckets, with the declared width", async () => {
    await loadExample();
    await waitForRun();
    openTimeline();
    await waitFor(() => {
      expect(screen.getByTestId("timeline-facts")).toBeInTheDocument();
    });
    expect(screen.getByTestId("timeline-facts").textContent).toContain("100 ms buckets");
    expect(screen.getByTestId("timeline-complete").textContent).toContain("all 1851 events retained");

    fireEvent.click(canvasNode("Primary database"));
    await waitFor(() => {
      expect(screen.getByTestId("drill-bucket-table")).toBeInTheDocument();
    });
    const rows = within(screen.getByTestId("drill-bucket-table")).getAllByRole("row");
    // One header row and one row per declared bucket.
    expect(rows.length).toBe(11);
    expect(rows[1]?.textContent).toContain("0–100");
  });
});


describe("simulation entry and actions", () => {
  it("opens examples from an empty Simulate canvas and keeps the loaded graph in Simulate", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("view-simulate"));
  fireEvent.click(screen.getByTestId("lens-trace"));
    expect(screen.queryByTestId("sim-overlay")).toBeNull();
    fireEvent.click(screen.getByTestId("load-example"));
    expect(screen.getByTestId("component-library")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Web service example/ }));
    await waitForRun();
    expect(screen.getByTestId("view-simulate")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("component-library")).not.toBeVisible();
  });

  it("runs and plays without opening settings", async () => {
    await loadExample();
    await waitForRun();
    const calls = simulateCalls.length;
    fireEvent.click(screen.getByTestId("run-simulation"));
    await waitFor(() => expect(simulateCalls.length).toBe(calls + 1));
    await waitFor(() => expect(screen.getByTestId("transport-play")).toHaveAttribute("aria-pressed", "true"));
    expect(screen.queryByTestId("run-panel")).toBeNull();
  });
});
