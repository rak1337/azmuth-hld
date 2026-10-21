import { render, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { NODE_KINDS, type NodeKind } from "@azmuth-hld/contracts";

import { ComponentInterior } from "./ComponentInterior";
import type { FrameStation } from "./frame";
import type { StationMetrics, StationSeries } from "./types";
import { interiorOf, INTERIOR_QUANTITIES } from "../graph/interiors";

/**
 * What an interior is allowed to draw.
 *
 * The rule the packet states — "where the model does not report a quantity, the interior must say 'not
 * modelled' rather than draw a plausible-looking gauge" — is asserted here per interior kind, together
 * with the converse: a figure the response does report must appear as the number the response gave.
 */

/** A station the trace reports, at an arbitrary playhead. */
function station(overrides: Partial<FrameStation> = {}): FrameStation {
  return {
    id: "primary",
    index: 0,
    queueDepth: 4,
    busyServers: 1,
    servers: 1,
    stateAtMs: 500,
    stateSequence: 12,
    lowerBound: false,
    rejectionsSeen: 0,
    rejecting: false,
    band: "saturated",
    ...overrides,
  };
}

/** The engine's aggregate for that station. */
function metrics(overrides: Partial<StationMetrics> = {}): StationMetrics {
  return {
    station: 0,
    station_id: "primary",
    kind: "database",
    servers: 1,
    pass_through: false,
    arrivals: 319,
    completed: 115,
    rejected: 0,
    in_system: 204,
    busy_ms: 969,
    capacity_ms: 1000,
    utilisation_permille: 969,
    latency: { status: "available", count: 115, min_ms: 30, median_ms: 30, p95_ms: 30, max_ms: 31 },
    ...overrides,
  };
}

/** One station's reported buckets. */
const series: StationSeries = {
  station: 0,
  station_id: "primary",
  buckets: Array.from({ length: 10 }, (_unused, index) => ({
    index,
    start_ms: index * 100,
    end_ms: index * 100 + 100,
    mean_queue_depth: index,
    max_queue_depth: index * 2,
    busy_ms: 100,
    capacity_ms: 100,
    utilisation_permille: index * 100,
    arrivals: 10,
    completions: 5,
    rejections: 0,
  })),
};

function renderInterior(kind: NodeKind, props: Partial<Parameters<typeof ComponentInterior>[0]> = {}) {
  return render(
    <ComponentInterior
      kind={kind}
      station={station()}
      metrics={metrics({ kind })}
      series={series}
      positionMs={500}
      {...props}
    />,
  );
}

describe("a component's interior", () => {
  it("renders for every kind the contract declares", () => {
    for (const kind of NODE_KINDS) {
      const view = renderInterior(kind);
      expect(within(view.container).getByTestId("interior")).toBeInTheDocument();
      // A run exists, so no card is a dead panel: every interior draws something.
      expect(within(view.container).getAllByRole("definition").length).toBeGreaterThan(0);
      view.unmount();
    }
  });

  it("prints the reported figures, not figures of its own", () => {
    const view = renderInterior("database");
    expect(within(view.container).getByTestId("interior-figure-in_service").textContent).toBe("1");
    expect(within(view.container).getByTestId("interior-figure-waiting").textContent).toBe("4");
    expect(within(view.container).getByTestId("interior-figure-utilisation").textContent).toBe("969 ‰");
    expect(within(view.container).getByTestId("interior-figure-latency").textContent).toBe("30 ms p95");
    view.unmount();
  });

  it("says 'not modelled' for every quantity the model does not report", () => {
    for (const kind of NODE_KINDS) {
      const interior = interiorOf(kind);
      const missing = INTERIOR_QUANTITIES[interior].filter((quantity) => quantity.source === "not_modelled");
      const view = renderInterior(kind);
      const list = within(view.container).queryByTestId("interior-not-modelled");
      if (missing.length === 0) {
        expect(list).toBeNull();
      } else {
        expect(list, `${kind} must state what is not modelled`).not.toBeNull();
        expect(list!.textContent).toContain("not modelled");
        for (const quantity of missing) {
          const row = within(view.container).getByTestId(`interior-not-modelled-${quantity.key}`);
          expect(row.getAttribute("title")).toBe(quantity.because ?? "");
        }
      }
      view.unmount();
    }
  });

  it("does not draw invented gauges when no station observation is retained", () => {
    const view = renderInterior("service", {
      station: station({ lowerBound: true, busyServers: 2, servers: 3 }),
      metrics: metrics({ kind: "service", servers: 3 }),
    });
    expect(within(view.container).getByTestId("interior-live").textContent).toBe("State unknown");
    expect(within(view.container).getByTestId("interior-figure-in_service").textContent).toBe("unavailable");
    expect(within(view.container).getByTestId("interior-figure-waiting").textContent).toBe("unavailable");
    view.unmount();
  });

  it("states a pass-through station has no servers instead of drawing an empty gauge", () => {
    const view = renderInterior("cdn", {
      station: station({ servers: 0, busyServers: 0, queueDepth: 0 }),
      metrics: metrics({ kind: "cdn", servers: 0, pass_through: true, utilisation_permille: null }),
    });
    expect(within(view.container).getByTestId("interior-live").textContent).toBe("no servers");
    expect(within(view.container).getByTestId("interior-figure-pass_through").textContent).toBe("pass-through");
    // Utilisation is reported as unavailable by the response, never as zero.
    expect(within(view.container).getByTestId("interior-figure-arrivals").textContent).toBe("319");
    view.unmount();
  });

  it("renders without a run at all, because the card still has to exist", () => {
    const view = render(
      <ComponentInterior kind="service" station={null} metrics={null} series={null} positionMs={0} />,
    );
    expect(within(view.container).getByTestId("interior-live").textContent).toBe("no servers");
    expect(within(view.container).getByTestId("interior-spark-empty")).toBeInTheDocument();
    expect(within(view.container).getByTestId("interior-figure-in_service").textContent).toBe("unavailable");
    expect(within(view.container).getByTestId("interior-figure-utilisation").textContent).toBe("not applicable");
    view.unmount();
  });

  it("draws no sparkline point beyond the cap, whatever the bucket count", () => {
    const many: StationSeries = {
      ...series,
      buckets: Array.from({ length: 5_000 }, (_unused, index) => ({ ...series.buckets[0]!, index })),
    };
    const view = renderInterior("database", { series: many });
    const spark = within(view.container).getByTestId("interior-spark");
    const points = spark.querySelector("polyline")?.getAttribute("points") ?? "";
    expect(points.split(" ").length).toBeLessThanOrEqual(28);
    view.unmount();
  });
});


it('shows reported logical cache counters and keeps missing observations unavailable', () => {
  const cache={ capacity_entries:2,entries:1,hits:2,misses:1,fills:1,evictions:0,expired:0,writes:1,invalidations:1,discarded_fills:0,pending_fills:0,abandoned_fills:0 };
  const view=renderInterior('cache',{ metrics:metrics({ kind:'cache',cache }) });
  expect(within(view.container).getByTestId('interior-figure-hits').textContent).toBe('2');
  expect(within(view.container).getByTestId('interior-figure-misses').textContent).toBe('1');
  expect(within(view.container).getByTestId('interior-figure-evictions').textContent).toBe('0');
  view.rerender(<ComponentInterior kind="cache" station={null} metrics={null} series={null} positionMs={0} />);
  expect(within(view.container).getByTestId('interior-figure-hits').textContent).toBe('unavailable');
  view.unmount();
});
