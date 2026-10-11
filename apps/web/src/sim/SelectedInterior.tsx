import { useMemo } from "react";
import type { Node } from "@azmuth-hld/contracts";
import { ComponentInterior } from "./ComponentInterior";
import { stationMetrics, stationSeries } from "./frame";
import { useSimulation } from "./SimulationProvider";

/** Full component detail is mounted only for the inspected component. */
export function SelectedInterior({ node }: { readonly node: Node }) {
  const { frame, report } = useSimulation();
  const station = frame?.stations.find((item) => item.id === node.id) ?? null;
  const metrics = useMemo(() => report === null ? null : stationMetrics(report, node.id), [report, node.id]);
  const series = useMemo(() => report === null ? null : stationSeries(report, node.id), [report, node.id]);
  if (frame === null || report === null || station === null) return null;
  return <section className="selected-interior" aria-label="Component interior">
    <ComponentInterior kind={node.kind} station={station} metrics={metrics}
      series={series} positionMs={frame.position} />
  </section>;
}
