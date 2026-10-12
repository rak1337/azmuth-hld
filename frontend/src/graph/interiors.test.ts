import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { NODE_KINDS } from "@azmuth-hld/contracts";

import {
  ENGINE_EXCLUSIONS,
  INTERIOR_KINDS,
  INTERIOR_LABELS,
  INTERIOR_OF_KIND,
  INTERIOR_QUANTITIES,
  interiorOf,
  QUOTED_EXCLUSIONS,
} from "./interiors";
import { sparkCursor, sparkOf, SPARK_SAMPLES } from "../sim/ComponentInterior";
import type { SimulationResponse, StationSeries } from "../sim/types";

/**
 * The interiors' gate.
 *
 * Criterion 2 of the packet has two halves, and both are asserted here rather than described: every
 * family has an interior, and a quantity the model does not report is marked `not_modelled` with the
 * engine's own reason.
 */

/** The response recorded from a live `POST /graphs/simulate` on the UI-002 example. */
const recorded = JSON.parse(
  readFileSync(join(__dirname, "..", "sim", "fixtures", "ui-002-example-simulate.json"), "utf8"),
) as SimulationResponse;

describe("the interior each kind draws", () => {
  it("places every contract kind in exactly one interior", () => {
    const placed = Object.keys(INTERIOR_OF_KIND);
    expect(placed).toHaveLength(NODE_KINDS.length);
    expect(new Set(placed)).toEqual(new Set(NODE_KINDS));
    for (const kind of NODE_KINDS) {
      expect(INTERIOR_KINDS).toContain(interiorOf(kind));
    }
  });

  it("uses every interior it declares", () => {
    const used = new Set(NODE_KINDS.map((kind) => interiorOf(kind)));
    expect([...INTERIOR_KINDS].filter((interior) => !used.has(interior))).toEqual([]);
  });

  it("names every interior, so no card shows a code", () => {
    for (const interior of INTERIOR_KINDS) {
      expect(INTERIOR_LABELS[interior].length).toBeGreaterThan(2);
    }
  });

  it("gives every quantity the model does not report a reason", () => {
    for (const interior of INTERIOR_KINDS) {
      for (const quantity of INTERIOR_QUANTITIES[interior]) {
        if (quantity.source === "not_modelled") {
          expect(quantity.because, `${interior}.${quantity.key} must say why`).toBeTruthy();
        }
      }
    }
  });

  it("quotes reasons the engine itself states in a real response", () => {
    const stated = recorded.not_modelled;
    for (const exclusion of QUOTED_EXCLUSIONS) {
      expect(stated, `the engine's own words: ${exclusion}`).toContain(exclusion);
    }
    // The three the packet names by family.
    expect(ENGINE_EXCLUSIONS.cache).toBe("cache hit ratio and eviction are not modelled");
    expect(ENGINE_EXCLUSIONS.database).toBe("database internals and replication lag are not modelled");
    expect(ENGINE_EXCLUSIONS.autoscaling).toBe("autoscaling is not modelled");
  });
});

/** One station's reported buckets. */
const series: StationSeries = {
  station: 0,
  station_id: "primary",
  buckets: Array.from({ length: 60 }, (_unused, index) => ({
    index,
    start_ms: index * 10,
    end_ms: index * 10 + 10,
    mean_queue_depth: index,
    max_queue_depth: index * 2,
    busy_ms: 10,
    capacity_ms: 10,
    utilisation_permille: index * 16,
    arrivals: 1,
    completions: 1,
    rejections: 0,
  })),
};

describe("the interior's sparkline", () => {
  it("draws from reported buckets only, and caps the number of points", () => {
    const spark = sparkOf(series);
    expect(spark).not.toBeNull();
    expect(spark!.values.length).toBeLessThanOrEqual(SPARK_SAMPLES);
    expect(spark!.label).toContain("utilisation");
    // Downsampling keeps the peak of each window rather than averaging it away.
    expect(Math.max(...spark!.values)).toBe(59 * 16);
  });

  it("falls back to the reported queue depth where the model reports no utilisation", () => {
    const passThrough: StationSeries = {
      ...series,
      buckets: series.buckets.map((bucket) => ({ ...bucket, utilisation_permille: null })),
    };
    const spark = sparkOf(passThrough);
    expect(spark!.label).toContain("queue depth");
    expect(Math.max(...spark!.values)).toBe(118);
  });

  it("reports no series as no series, rather than drawing an empty one", () => {
    expect(sparkOf(null)).toBeNull();
    expect(sparkOf({ station: 0, station_id: "x", buckets: [] })).toBeNull();
  });

  it("places the cursor in the bucket the playhead is inside", () => {
    const sampled = sparkOf(series)!.values.length;
    expect(sparkCursor(series, sampled, 0)).toBe(0);
    expect(sparkCursor(series, sampled, 599)).toBe(sampled - 1);
    // Mid-run lands inside the sampled series, never outside it.
    const middle = sparkCursor(series, sampled, 305)!;
    expect(middle).toBeGreaterThan(0);
    expect(middle).toBeLessThan(sampled);
    expect(sparkCursor(null, sampled, 0)).toBeNull();
  });
});
