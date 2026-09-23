import type { Node } from "@azmuth-hld/contracts";
import { ComponentInterior } from "./ComponentInterior";
import { stationMetrics, stationSeries } from "./frame";
import { useSimulation } from "./SimulationProvider";

/** Full component detail is mounted only for the inspected component. */
export function SelectedInterior({ node }: { readonly node: Node }) {
  const { frame, report } = useSimulation();
  const station = frame?.stations.find((item) => item.id === node.id) ?? null;
  if (frame === null || report === null || station === null) return null;
  return <section className="selected-interior" aria-label="Component interior">
    <ComponentInterior kind={node.kind} station={station} metrics={stationMetrics(report, node.id)}
      series={stationSeries(report, node.id)} positionMs={frame.position} />
  </section>;
}
