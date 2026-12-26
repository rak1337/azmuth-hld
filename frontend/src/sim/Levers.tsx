/**
 * The levers: capacity, dragged on the station's own card.
 *
 * The design asks for what-if by hand rather than by form. There is no Run button here. A drag on the
 * replica count edits the document's own configuration and the run re-simulates under the playhead; a
 * drag on the service time edits the run input and does the same. The previous run's waiting count stays
 * in each component’s queue tooltip for comparison at the same playback instant.
 *
 * The handles are the contract's. `PERMITTED_CONFIG_KEYS` says which numeric configuration a kind
 * accepts, and the capacity response's own `kind_parameters` says whether the kind is scalable at all and
 * what a change is expressed as. Where the contract has no field — a database declares only `engine` — the
 * card says so and offers the service time instead, which is what the capacity response itself recommends
 * for that kind. A lever that does nothing is worse than a stated absence.
 */

import type { NodeKind } from "@azmuth-hld/contracts";

import { Badge, Icon } from "@azmuth-hld/ui";

import { CONFIG_NUMERIC_BOUNDS, PERMITTED_CONFIG_KEYS, type NodeConfigurationInput } from "../graph/model";
import { formatPermille, parseWholeNumber, sweepLeavesOut } from "./runInputs";
import { useSimulation } from "./SimulationProvider";

/** Props for the levers of one station. */
export interface LeversProps {
  readonly nodeId: string;
  readonly kind: NodeKind;
  /** The component's declared configuration, as the document holds it. */
  readonly configuration: Readonly<Record<string, unknown>>;
  /** Applies a configuration change; the debounced re-run follows the document. */
  readonly onConfigure: (id: string, configuration: NodeConfigurationInput) => void;
}

/** A labelled drag handle. */
function Lever({
  id,
  label,
  value,
  minimum,
  maximum,
  hint,
  testId,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly minimum: number;
  readonly maximum: number;
  readonly hint: string;
  readonly testId: string;
  readonly onChange: (next: number) => void;
}) {
  return (
    <label className="lever" htmlFor={id}>
      <span className="lever__head">
        <span className="lever__label">{label}</span>
        <span className="lever__value ui-tabular" data-testid={`${testId}-value`}>
          {value}
        </span>
      </span>
      <input
        id={id}
        className="lever__range"
        type="range"
        min={minimum}
        max={maximum}
        step={1}
        value={value}
        data-testid={testId}
        onChange={(event) => {
          const parsed = parseWholeNumber(event.target.value, minimum);
          if (parsed !== null && parsed <= maximum) {
            onChange(parsed);
          }
        }}
      />
      <span className="lever__hint">{hint}</span>
    </label>
  );
}

/** The capacity levers for one station. */
export function Levers({ nodeId, kind, configuration, onConfigure }: LeversProps) {
  const { settings, updateSettings, capacity, previousReport, report } = useSimulation();
  const leftOut = sweepLeavesOut(settings);
  const permitted = PERMITTED_CONFIG_KEYS[kind] ?? [];
  const numeric = permitted.filter((key): key is "replicas" | "concurrency" => key === "replicas" || key === "concurrency");
  const parameters = capacity?.model.kind_parameters.find((candidate) => candidate.kind === kind) ?? null;
  const serviceTime = settings.serviceMs[kind];
  const candidate =
    capacity?.guidance.status === "derived"
      ? capacity.guidance.candidates.find(
          (entry) =>
            (entry.from_servers !== null || entry.from_service_ms !== null) &&
            (capacity.guidance.status === "derived" ? capacity.guidance.binding_station : "") === nodeId,
        ) ?? null
      : null;

  return (
    <div className="levers" data-testid="levers" data-station={nodeId}>
      <p className="levers__head">
        <Icon name="sliders" size={13} />
        <span>Drag a slider and the run updates at this moment in the replay.</span>
      </p>

      {numeric.length === 0 ? (
        <p className="levers__absent" data-testid="levers-no-replicas">
          {parameters === null
            ? `${kind} declares no numeric capacity field in contract v0, so there is no replica handle here; its service time is the lever.`
            : `${kind} is ${parameters.scalable ? "scalable" : "not scalable"}: the capacity response expresses a change to it as ${parameters.expressed_as}.`}
        </p>
      ) : (
        numeric.map((key) => {
          const bounds = CONFIG_NUMERIC_BOUNDS[key];
          const current = typeof configuration[key] === "number" ? (configuration[key] as number) : 1;
          return (
            <Lever
              key={key}
              id={`lever-${nodeId}-${key}`}
              label={key === "replicas" ? "Replicas" : "Concurrency"}
              value={current}
              minimum={bounds.min}
              maximum={Math.min(bounds.max, 40)}
              hint={
                previousReport === null
                  ? "the document's own declaration; a change re-runs the simulation"
                  : "Hover a part’s queue figure to compare it with the previous run."
              }
              testId={`lever-${key}`}
              onChange={(next) => {
                onConfigure(nodeId, { [key]: next });
              }}
            />
          );
        })
      )}

      {serviceTime === undefined ? (
        <p className="levers__absent" data-testid="levers-no-service">
          {`The engine applies its own default service time for ${kind}, and this surface never seeded one, so there is no service-time handle to drag.`}
        </p>
      ) : (
        <Lever
          id={`lever-${nodeId}-service`}
          label="Service time (ms)"
          value={serviceTime}
          minimum={1}
          maximum={Math.max(200, serviceTime * 4)}
          hint="How long one request takes here. An assumption of this run, not part of the drawing."
          testId="lever-service"
          onChange={(next) => {
            updateSettings({ serviceMs: { ...settings.serviceMs, [kind]: next } });
          }}
        />
      )}

      {report === null ? null : (
        <p className="levers__baseline" data-testid="levers-baseline">
          {previousReport === null
            ? "Run again after a change to compare with this baseline."
            : `Queue summaries compare the previous run at the same instant; ${nodeId} reported ${formatPermille(
                report.stations.find((station) => station.station_id === nodeId)?.utilisation_permille ?? null,
              )} now against ${formatPermille(
                previousReport.stations.find((station) => station.station_id === nodeId)?.utilisation_permille ?? null,
              )} before.`}
        </p>
      )}

      {candidate === null ? null : (
        <p className="levers__projection" data-testid="levers-projection">
          <Badge tone="warn">projection</Badge>
          {` the capacity response re-simulated ${candidate.change.replace(/_/g, " ")} at ${nodeId} and observed ${
            candidate.projection === null
              ? "no projection"
              : `${formatPermille(candidate.projection.observed_utilisation_permille)} — ${candidate.projection.verdict}`
          }${leftOut === null ? "" : `. ${leftOut}`}`}
        </p>
      )}
    </div>
  );
}
