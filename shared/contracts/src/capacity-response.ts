/** GENERATED FILE - DO NOT EDIT. Source: backend/engine (Rust), the whole response as the engine serializes it. Regenerate with cargo run -p azmuth-hld-engine --example export_response_schema and pnpm contracts:gen. */

/**
 * Why a run stopped.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "StopReason".
 */
export type StopReason =
  "duration_reached" | "drained" | "event_budget_exhausted" | "time_budget_exhausted" | "cancelled" | "bounded";
/**
 * Kind of a System Graph node.
 *
 * Grouped by role. The first seven variants are the 0.1.0 vocabulary, retained unchanged so a 0.1.0
 * document keeps parsing; `load_balancer` is the v0 generic distributor and `external` is the v0 name
 * for a system outside the boundary (see `external_system`). Both are documented as legacy in
 * ADR-0013 and are scheduled for removal only at 1.0.0.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "NodeKind".
 */
export type NodeKind =
  | "service"
  | "worker"
  | "database"
  | "cache"
  | "queue"
  | "load_balancer"
  | "external"
  | "dns"
  | "cdn"
  | "waf"
  | "network_load_balancer"
  | "application_load_balancer"
  | "api_gateway"
  | "reverse_proxy"
  | "serverless_function"
  | "container_platform"
  | "virtual_machine"
  | "search_index"
  | "object_storage"
  | "data_warehouse"
  | "time_series_store"
  | "vector_store"
  | "event_stream"
  | "pub_sub_topic"
  | "model_inference"
  | "embedding_service"
  | "training_job"
  | "web_client"
  | "mobile_client"
  | "external_system"
  | "identity_provider"
  | "region"
  | "availability_zone"
  | "virtual_network";
/**
 * The result of the scaling-guidance derivation.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "Guidance".
 */
export type Guidance =
  | {
      /**
       * How guidance is defined.
       */
      definition: string;
      /**
       * Why no guidance was derived.
       */
      reason: string;
      status: "not_applicable";
    }
  | {
      /**
       * Utilisation before the change.
       */
      before_permille: number;
      /**
       * Kind of the binding station.
       */
      binding_kind: string;
      /**
       * Metric that binds.
       */
      binding_metric: string;
      /**
       * Station the constraint binds at.
       */
      binding_station: string;
      /**
       * Candidates, in the order they were derived.
       */
      candidates: Candidate[];
      /**
       * How guidance is defined.
       */
      definition: string;
      inputs: GuidanceInputs;
      /**
       * The arrival interval it converts to.
       */
      interval_ms: number;
      load: LoadRate;
      /**
       * Position of the load the guidance was derived at.
       */
      point_index: number;
      /**
       * Index of the recommended candidate, when one is recommended.
       */
      recommended: number | null;
      /**
       * Why that candidate is recommended.
       */
      recommended_reason: string;
      status: "derived";
      /**
       * Threshold the change must clear.
       */
      threshold_permille: number;
    };
/**
 * The result of the headroom search.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "Headroom".
 */
export type Headroom =
  | {
      /**
       * How headroom is defined.
       */
      definition: string;
      /**
       * The arrival interval the qualifying load converts to.
       */
      interval_ms: number;
      load: LoadRate1;
      /**
       * End-to-end p95 latency the point reported, when it had samples.
       */
      p95_ms: number | null;
      /**
       * Position of the qualifying load in the sweep.
       */
      point_index: number;
      /**
       * Rejections the point reported.
       */
      rejected: number;
      status: "found";
    }
  | {
      /**
       * How headroom is defined.
       */
      definition: string;
      /**
       * The arrival interval it converts to.
       */
      interval_ms: number;
      load: LoadRate2;
      /**
       * End-to-end p95 latency the point reported, when it had samples.
       */
      p95_ms: number | null;
      /**
       * Position of the highest complete load in the sweep.
       */
      point_index: number;
      /**
       * Rejections the point reported.
       */
      rejected: number;
      status: "sweep_exhausted";
    }
  | {
      /**
       * How headroom is defined.
       */
      definition: string;
      /**
       * Points that were complete and therefore considered.
       */
      qualifying_points: number;
      status: "none_qualified";
    };
/**
 * Latency statistics over completed requests.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "LatencyStats".
 */
export type LatencyStats =
  | {
      status: "unavailable";
    }
  | {
      /**
       * Number of samples.
       */
      count: number;
      /**
       * Largest observed latency.
       */
      max_ms: number;
      /**
       * Nearest-rank median.
       */
      median_ms: number;
      /**
       * Smallest observed latency.
       */
      min_ms: number;
      /**
       * Nearest-rank 95th percentile.
       */
      p95_ms: number;
      /**
       * Nearest-rank 99.9th percentile: one request in a thousand is slower.
       */
      p999_ms: number;
      /**
       * Nearest-rank 99th percentile: one request in a hundred is slower.
       */
      p99_ms: number;
      status: "available";
    };
/**
 * A declared range of loads, or an explicit list.
 *
 * A range is expanded in requests per hour: `start + i * step` for `i` in `0..count`, so a step in
 * seconds and a start in hours add without a unit conversion the caller cannot see. Each expanded
 * point is echoed in requests per hour. An explicit list is kept verbatim and must be strictly
 * increasing in requests per hour, so "the first load" and "the highest load" are well defined.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "LoadSweep".
 */
export type LoadSweep =
  | {
      /**
       * Number of points. Must be at least one.
       */
      count: number;
      kind: "range";
      start: LoadRate6;
      step: LoadRate7;
    }
  | {
      kind: "explicit";
      /**
       * The declared loads.
       */
      loads: LoadRate8[];
    };
/**
 * Unit an offered load is declared in.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "LoadUnit".
 */
export type LoadUnit = "per_second" | "per_minute" | "per_hour";
/**
 * Stable discriminator for one typed refusal.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "RefusalCode".
 */
export type RefusalCode =
  | "validator_rejected"
  | "no_nodes"
  | "no_ingress"
  | "unknown_ingress"
  | "ingress_without_route"
  | "too_many_stations"
  | "too_many_routes"
  | "unresolvable_route"
  | "zero_servers"
  | "too_many_servers"
  | "too_much_ingress"
  | "run_input_out_of_bounds"
  | "duration_over_limit"
  | "arrivals_over_limit"
  | "trace_events_over_limit"
  | "buckets_over_limit"
  | "engine_refused"
  | "unparseable"
  | "sweep_empty"
  | "sweep_over_limit"
  | "sweep_arrivals_over_limit"
  | "zero_rate"
  | "zero_step"
  | "rate_out_of_bounds"
  | "sweep_not_increasing"
  | "threshold_out_of_bounds"
  | "tolerance_out_of_bounds"
  | "no_budget_declared";
/**
 * The result of the saturation search.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "Saturation".
 */
export type Saturation =
  | {
      /**
       * Metric that made it binding.
       */
      binding_metric: string;
      /**
       * Station that first exceeded the threshold.
       */
      binding_station: string;
      /**
       * How the crossing is defined.
       */
      definition: string;
      /**
       * The arrival interval the crossing load converts to.
       */
      interval_ms: number;
      load: LoadRate5;
      /**
       * Value the station reported.
       */
      observed_permille: number;
      /**
       * Position of the crossing load in the sweep.
       */
      point_index: number;
      status: "reached";
      /**
       * Threshold the station exceeded.
       */
      threshold_permille: number;
    }
  | {
      /**
       * How the crossing is defined.
       */
      definition: string;
      /**
       * Highest station utilisation any complete point reported.
       */
      highest_observed_permille: number;
      status: "not_reached";
      /**
       * Threshold that was not exceeded.
       */
      threshold_permille: number;
    };
/**
 * What the boundary decided about a simulate request.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "SimulationOutcome".
 */
export type SimulationOutcome = "completed" | "refused" | "unparseable";
/**
 * How the model treats one node kind.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "StationRole".
 */
export type StationRole = "queueing" | "pass_through";
/**
 * The result of the throughput-saturation search: where the network stops completing more work.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "ThroughputSaturation".
 */
export type ThroughputSaturation =
  | {
      /**
       * Metric that makes it binding.
       */
      binding_metric: string;
      /**
       * Station the sweep reports as the peak-utilisation station at this load, when one exists.
       */
      binding_station: string | null;
      /**
       * How the saturation is defined.
       */
      definition: string;
      /**
       * The arrival interval the saturation load converts to.
       */
      interval_ms: number;
      load: LoadRate9;
      /**
       * Requests the network completed at this load.
       */
      observed_completed: number;
      /**
       * Position of the saturation load in the sweep.
       */
      point_index: number;
      /**
       * Requests it completed at the load below.
       */
      previous_completed: number;
      status: "reached";
    }
  | {
      /**
       * How the saturation is defined.
       */
      definition: string;
      /**
       * Requests the network completed at the highest complete load.
       */
      highest_observed_completed: number;
      status: "not_reached";
    };

/**
 * The single response shape every answered capacity request carries.
 */
export interface CapacityResponse {
  bounds: CapacityBounds;
  /**
   * Every transport cap that actually bound this request.
   */
  caps_applied: AppliedCap[];
  /**
   * Domain contract version this service was compiled against.
   */
  contract_version: string;
  /**
   * `schema_version` read from the submitted graph, or `None` when it could not be read.
   */
  contract_version_seen: string | null;
  /**
   * Simulation model version that produced the result.
   */
  model_version: string;
  /**
   * What was explicitly not modelled. Always stated, so no approximation is silent.
   */
  not_modelled: string[];
  /**
   * What the boundary decided.
   */
  outcome: "completed" | "refused" | "unparseable";
  refusal?: Refusal;
  /**
   * Version of this response contract.
   */
  report_version: string;
  result?: CapacityReport;
}
/**
 * The transport bounds in force.
 */
export interface CapacityBounds {
  /**
   * Largest accepted request body, in bytes.
   */
  max_body_bytes: number;
  /**
   * Most declared time buckets.
   */
  max_buckets: number;
  /**
   * Longest declared simulated window, in milliseconds.
   */
  max_duration_ms: number;
  /**
   * Most trace events one request may ask the engine to retain.
   */
  max_retained_trace_events: number;
  /**
   * Most scheduled request-arrivals per point, summed over every ingress.
   */
  max_scheduled_arrivals: number;
  /**
   * Most points one sweep may declare.
   */
  max_sweep_points: number;
  /**
   * Most scheduled request-arrivals across a whole sweep, summed over every point.
   */
  max_sweep_scheduled_arrivals: number;
}
/**
 * One transport cap that bound this request.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "AppliedCap".
 */
export interface AppliedCap {
  /**
   * Name of the cap.
   */
  cap: string;
  /**
   * Value the cap allows.
   */
  limit: number;
  /**
   * Value the request or run produced.
   */
  observed: number;
}
/**
 * The refusal, when the outcome is `refused` or `unparseable`.
 */
export interface Refusal {
  /**
   * Name of the transport cap that applied, when one did.
   */
  cap?: string;
  /**
   * Stable discriminator.
   */
  code:
    | "validator_rejected"
    | "no_nodes"
    | "no_ingress"
    | "unknown_ingress"
    | "ingress_without_route"
    | "too_many_stations"
    | "too_many_routes"
    | "unresolvable_route"
    | "zero_servers"
    | "too_many_servers"
    | "too_much_ingress"
    | "run_input_out_of_bounds"
    | "duration_over_limit"
    | "arrivals_over_limit"
    | "trace_events_over_limit"
    | "buckets_over_limit"
    | "engine_refused"
    | "unparseable"
    | "sweep_empty"
    | "sweep_over_limit"
    | "sweep_arrivals_over_limit"
    | "zero_rate"
    | "zero_step"
    | "rate_out_of_bounds"
    | "sweep_not_increasing"
    | "threshold_out_of_bounds"
    | "tolerance_out_of_bounds"
    | "no_budget_declared";
  /**
   * Offending run input, when a run input is at fault.
   */
  field?: string;
  /**
   * Value the cap allows.
   */
  limit?: number;
  /**
   * Human-readable reason.
   */
  message: string;
  /**
   * Value the request asked for.
   */
  observed?: number;
  /**
   * Validator failures, when the validator is what refused the document.
   */
  validator_errors?: ValidatorFailure[];
}
/**
 * One validator failure carried through a refusal: the stable code and the document path.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "ValidatorFailure".
 */
export interface ValidatorFailure {
  /**
   * Stable validator error code.
   */
  code: string;
  /**
   * Document path the failure points at.
   */
  path: string;
}
/**
 * The capacity report, when the outcome is `completed`. Absent on every refusal.
 */
export interface CapacityReport {
  analysis: AnalysisInputs;
  /**
   * Every assumption this analysis adds on top of the mapping's own.
   */
  assumptions: string[];
  /**
   * Contract version of the document that produced the model.
   */
  contract_version: string;
  /**
   * Graph identifier, echoed for provenance.
   */
  graph_id: string;
  /**
   * The derived scaling guidance.
   */
  guidance:
    | {
        /**
         * How guidance is defined.
         */
        definition: string;
        /**
         * Why no guidance was derived.
         */
        reason: string;
        status: "not_applicable";
      }
    | {
        /**
         * Utilisation before the change.
         */
        before_permille: number;
        /**
         * Kind of the binding station.
         */
        binding_kind: string;
        /**
         * Metric that binds.
         */
        binding_metric: string;
        /**
         * Station the constraint binds at.
         */
        binding_station: string;
        /**
         * Candidates, in the order they were derived.
         */
        candidates: Candidate[];
        /**
         * How guidance is defined.
         */
        definition: string;
        inputs: GuidanceInputs;
        /**
         * The arrival interval it converts to.
         */
        interval_ms: number;
        load: LoadRate;
        /**
         * Position of the load the guidance was derived at.
         */
        point_index: number;
        /**
         * Index of the recommended candidate, when one is recommended.
         */
        recommended: number | null;
        /**
         * Why that candidate is recommended.
         */
        recommended_reason: string;
        status: "derived";
        /**
         * Threshold the change must clear.
         */
        threshold_permille: number;
      };
  /**
   * The modelled headroom.
   */
  headroom:
    | {
        /**
         * How headroom is defined.
         */
        definition: string;
        /**
         * The arrival interval the qualifying load converts to.
         */
        interval_ms: number;
        load: LoadRate1;
        /**
         * End-to-end p95 latency the point reported, when it had samples.
         */
        p95_ms: number | null;
        /**
         * Position of the qualifying load in the sweep.
         */
        point_index: number;
        /**
         * Rejections the point reported.
         */
        rejected: number;
        status: "found";
      }
    | {
        /**
         * How headroom is defined.
         */
        definition: string;
        /**
         * The arrival interval it converts to.
         */
        interval_ms: number;
        load: LoadRate2;
        /**
         * End-to-end p95 latency the point reported, when it had samples.
         */
        p95_ms: number | null;
        /**
         * Position of the highest complete load in the sweep.
         */
        point_index: number;
        /**
         * Rejections the point reported.
         */
        rejected: number;
        status: "sweep_exhausted";
      }
    | {
        /**
         * How headroom is defined.
         */
        definition: string;
        /**
         * Points that were complete and therefore considered.
         */
        qualifying_points: number;
        status: "none_qualified";
      };
  model: CapacityModel;
  /**
   * Model version that executed the sweep.
   */
  model_version: string;
  /**
   * What is explicitly not modelled.
   */
  not_modelled: string[];
  /**
   * One result per swept load, in sweep order.
   */
  points: LoadPoint[];
  /**
   * Graph revision, echoed for provenance.
   */
  revision: string;
  run: CapacityRunInputs;
  /**
   * The modelled saturation point.
   */
  saturation:
    | {
        /**
         * Metric that made it binding.
         */
        binding_metric: string;
        /**
         * Station that first exceeded the threshold.
         */
        binding_station: string;
        /**
         * How the crossing is defined.
         */
        definition: string;
        /**
         * The arrival interval the crossing load converts to.
         */
        interval_ms: number;
        load: LoadRate5;
        /**
         * Value the station reported.
         */
        observed_permille: number;
        /**
         * Position of the crossing load in the sweep.
         */
        point_index: number;
        status: "reached";
        /**
         * Threshold the station exceeded.
         */
        threshold_permille: number;
      }
    | {
        /**
         * How the crossing is defined.
         */
        definition: string;
        /**
         * Highest station utilisation any complete point reported.
         */
        highest_observed_permille: number;
        status: "not_reached";
        /**
         * Threshold that was not exceeded.
         */
        threshold_permille: number;
      };
  /**
   * Seed every point used.
   */
  seed: number;
  summary: SweepSummary;
  /**
   * The sweep as declared.
   */
  sweep:
    | {
        /**
         * Number of points. Must be at least one.
         */
        count: number;
        kind: "range";
        start: LoadRate6;
        step: LoadRate7;
      }
    | {
        kind: "explicit";
        /**
         * The declared loads.
         */
        loads: LoadRate8[];
      };
  /**
   * The modelled throughput saturation: where the network stops completing work it is offered.
   */
  throughput_saturation:
    | {
        /**
         * Metric that makes it binding.
         */
        binding_metric: string;
        /**
         * Station the sweep reports as the peak-utilisation station at this load, when one exists.
         */
        binding_station: string | null;
        /**
         * How the saturation is defined.
         */
        definition: string;
        /**
         * The arrival interval the saturation load converts to.
         */
        interval_ms: number;
        load: LoadRate9;
        /**
         * Requests the network completed at this load.
         */
        observed_completed: number;
        /**
         * Position of the saturation load in the sweep.
         */
        point_index: number;
        /**
         * Requests it completed at the load below.
         */
        previous_completed: number;
        status: "reached";
      }
    | {
        /**
         * How the saturation is defined.
         */
        definition: string;
        /**
         * Requests the network completed at the highest complete load.
         */
        highest_observed_completed: number;
        status: "not_reached";
      };
}
/**
 * The thresholds and budgets as declared.
 */
export interface AnalysisInputs {
  /**
   * End-to-end p95 latency budget in milliseconds, or `None` for no latency budget.
   */
  latency_budget_ms: number | null;
  /**
   * Most rejections one point may produce, or `None` for no rejection budget.
   */
  rejection_budget: number | null;
  /**
   * How far, in per-mille, a projection may miss its prediction and still match.
   */
  tolerance_permille: number;
  /**
   * Utilisation, in whole per-mille, a station must exceed to be saturated.
   */
  utilisation_threshold_permille: number;
}
/**
 * One scaling candidate: the smallest change of its kind that clears the threshold.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "Candidate".
 */
export interface Candidate {
  /**
   * `add_servers` or `reduce_service_ms`.
   */
  change: string;
  /**
   * The arithmetic that produced the change, with the numbers it used.
   */
  derivation: string;
  /**
   * Where the change is expressed.
   */
  expressed_as: string;
  /**
   * Whether the contract declares a field that expresses this change.
   */
  expressible_in_contract: boolean;
  /**
   * Server count before the change, for a server change.
   */
  from_servers: number | null;
  /**
   * Service time before the change, for a service-time change.
   */
  from_service_ms: number | null;
  /**
   * Why the change could not be projected, when it could not.
   */
  note: string | null;
  /**
   * Utilisation the change is predicted to produce, in whole per-mille.
   */
  predicted_utilisation_permille: number;
  /**
   * The re-simulated result, when the change was projected.
   */
  projection: Projection | null;
  /**
   * Server count after the change, for a server change.
   */
  to_servers: number | null;
  /**
   * Service time after the change, for a service-time change.
   */
  to_service_ms: number | null;
}
/**
 * The re-simulated result of applying one candidate at the binding load.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "Projection".
 */
export interface Projection {
  /**
   * Whether the projected utilisation is at or below the declared threshold.
   */
  clears_threshold: boolean;
  /**
   * Whether the projected run conserved requests.
   */
  conservation_holds: boolean;
  /**
   * Why the verdict is what it is, with the numbers.
   */
  explanation: string;
  /**
   * Whether the projected utilisation is strictly below the pre-change value.
   */
  improved: boolean;
  /**
   * Requests that finished a journey after the change.
   */
  observed_completed: number;
  /**
   * End-to-end p95 latency after the change, when it had samples.
   */
  observed_p95_ms: number | null;
  /**
   * Requests rejected after the change.
   */
  observed_rejected: number;
  /**
   * Utilisation the binding station reported after the change.
   */
  observed_utilisation_permille: number | null;
  /**
   * `matched`, `did_not_match` or `not_projected`.
   */
  verdict: string;
  /**
   * Whether the projected utilisation is at or below the prediction plus the tolerance.
   */
  within_tolerance: boolean;
}
/**
 * Inputs every candidate was derived from.
 */
export interface GuidanceInputs {
  /**
   * Observation boundary the measurement covers.
   */
  covered_ms: number;
  /**
   * Offered work in per-mille of one server's capacity: `ceil(arrivals * service_ms * 1000 / covered_ms)`.
   */
  offered_work_permille: number;
  parameters: KindCapacity;
  /**
   * Servers the model declares for the binding station.
   */
  servers: number;
  /**
   * Service time the model declares for the binding station.
   */
  service_ms: number;
  /**
   * Station-arrivals the binding point measured.
   */
  station_arrivals: number;
}
/**
 * Which capacity knob a node kind offers, and what changing it means.
 *
 * This is the per-kind parameter table the analysis reads instead of branching on kind. A new
 * [`NodeKind`] is one entry here.
 */
export interface KindCapacity {
  /**
   * Where a change to this kind is expressed.
   */
  expressed_as: string;
  /**
   * The kind this row describes.
   */
  kind:
    | "service"
    | "worker"
    | "database"
    | "cache"
    | "queue"
    | "load_balancer"
    | "external"
    | "dns"
    | "cdn"
    | "waf"
    | "network_load_balancer"
    | "application_load_balancer"
    | "api_gateway"
    | "reverse_proxy"
    | "serverless_function"
    | "container_platform"
    | "virtual_machine"
    | "search_index"
    | "object_storage"
    | "data_warehouse"
    | "time_series_store"
    | "vector_store"
    | "event_stream"
    | "pub_sub_topic"
    | "model_inference"
    | "embedding_service"
    | "training_job"
    | "web_client"
    | "mobile_client"
    | "external_system"
    | "identity_provider"
    | "region"
    | "availability_zone"
    | "virtual_network";
  /**
   * Whether the station queues and serves, or passes through.
   */
  role: string;
  /**
   * Whether the contract declares a field that raises this kind's server count.
   */
  scalable: boolean;
  /**
   * The contract field that raises the server count, when one exists.
   */
  scale_field: string | null;
}
/**
 * The load the guidance was derived at.
 */
export interface LoadRate {
  /**
   * Unit the value is expressed in.
   */
  unit: "per_second" | "per_minute" | "per_hour";
  /**
   * Requests per `unit`. Must be at least one.
   */
  value: number;
}
/**
 * The qualifying load.
 */
export interface LoadRate1 {
  /**
   * Unit the value is expressed in.
   */
  unit: "per_second" | "per_minute" | "per_hour";
  /**
   * Requests per `unit`. Must be at least one.
   */
  value: number;
}
/**
 * The highest tested load.
 */
export interface LoadRate2 {
  /**
   * Unit the value is expressed in.
   */
  unit: "per_second" | "per_minute" | "per_hour";
  /**
   * Requests per `unit`. Must be at least one.
   */
  value: number;
}
/**
 * The derived model, summarised.
 */
export interface CapacityModel {
  /**
   * The mapping assumptions the base model declared.
   */
  assumptions: string[];
  /**
   * Ingress station indices, in station order.
   */
  ingress: number[];
  /**
   * Ingress node identifiers.
   */
  ingress_ids: string[];
  /**
   * The per-kind capacity parameter table.
   */
  kind_parameters: KindCapacity1[];
  /**
   * What the base model does not model.
   */
  not_modelled: string[];
  /**
   * Stations in station order.
   */
  stations: CapacityStation[];
}
/**
 * Which capacity knob a node kind offers, and what changing it means.
 *
 * This is the per-kind parameter table the analysis reads instead of branching on kind. A new
 * [`NodeKind`] is one entry here.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "KindCapacity".
 */
export interface KindCapacity1 {
  /**
   * Where a change to this kind is expressed.
   */
  expressed_as: string;
  /**
   * The kind this row describes.
   */
  kind:
    | "service"
    | "worker"
    | "database"
    | "cache"
    | "queue"
    | "load_balancer"
    | "external"
    | "dns"
    | "cdn"
    | "waf"
    | "network_load_balancer"
    | "application_load_balancer"
    | "api_gateway"
    | "reverse_proxy"
    | "serverless_function"
    | "container_platform"
    | "virtual_machine"
    | "search_index"
    | "object_storage"
    | "data_warehouse"
    | "time_series_store"
    | "vector_store"
    | "event_stream"
    | "pub_sub_topic"
    | "model_inference"
    | "embedding_service"
    | "training_job"
    | "web_client"
    | "mobile_client"
    | "external_system"
    | "identity_provider"
    | "region"
    | "availability_zone"
    | "virtual_network";
  /**
   * Whether the station queues and serves, or passes through.
   */
  role: string;
  /**
   * Whether the contract declares a field that raises this kind's server count.
   */
  scalable: boolean;
  /**
   * The contract field that raises the server count, when one exists.
   */
  scale_field: string | null;
}
/**
 * One station as the capacity report describes the model.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "CapacityStation".
 */
export interface CapacityStation {
  /**
   * Node kind, as its stable wire name.
   */
  kind: string;
  parameters: KindCapacity2;
  /**
   * Queueing or pass-through.
   */
  role: "queueing" | "pass_through";
  /**
   * Parallel servers the model declares.
   */
  servers: number;
  /**
   * Service time the model declares.
   */
  service_ms: number;
  /**
   * Station index.
   */
  station: number;
  /**
   * Node identifier.
   */
  station_id: string;
}
/**
 * Which capacity knob a node kind offers, and what changing it means.
 *
 * This is the per-kind parameter table the analysis reads instead of branching on kind. A new
 * [`NodeKind`] is one entry here.
 */
export interface KindCapacity2 {
  /**
   * Where a change to this kind is expressed.
   */
  expressed_as: string;
  /**
   * The kind this row describes.
   */
  kind:
    | "service"
    | "worker"
    | "database"
    | "cache"
    | "queue"
    | "load_balancer"
    | "external"
    | "dns"
    | "cdn"
    | "waf"
    | "network_load_balancer"
    | "application_load_balancer"
    | "api_gateway"
    | "reverse_proxy"
    | "serverless_function"
    | "container_platform"
    | "virtual_machine"
    | "search_index"
    | "object_storage"
    | "data_warehouse"
    | "time_series_store"
    | "vector_store"
    | "event_stream"
    | "pub_sub_topic"
    | "model_inference"
    | "embedding_service"
    | "training_job"
    | "web_client"
    | "mobile_client"
    | "external_system"
    | "identity_provider"
    | "region"
    | "availability_zone"
    | "virtual_network";
  /**
   * Whether the station queues and serves, or passes through.
   */
  role: string;
  /**
   * Whether the contract declares a field that raises this kind's server count.
   */
  scalable: boolean;
  /**
   * The contract field that raises the server count, when one exists.
   */
  scale_field: string | null;
}
/**
 * Everything one swept load reported.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "LoadPoint".
 */
export interface LoadPoint {
  /**
   * Aggregate effective offered rate across every ingress stream, per hour.
   */
  aggregate_effective_per_hour: number;
  /**
   * Whether the run reached the observation boundary rather than stopping at a budget.
   */
  complete: boolean;
  /**
   * Whether `ingress_arrivals == completed + rejected + in_system` for this point.
   */
  conservation_holds: boolean;
  conversion: RateConversion;
  /**
   * The observation boundary in milliseconds.
   */
  covered_ms: number;
  /**
   * End-to-end latency over the requests that finished a journey.
   */
  end_to_end_latency:
    | {
        status: "unavailable";
      }
    | {
        /**
         * Number of samples.
         */
        count: number;
        /**
         * Largest observed latency.
         */
        max_ms: number;
        /**
         * Nearest-rank median.
         */
        median_ms: number;
        /**
         * Smallest observed latency.
         */
        min_ms: number;
        /**
         * Nearest-rank 95th percentile.
         */
        p95_ms: number;
        /**
         * Nearest-rank 99.9th percentile: one request in a thousand is slower.
         */
        p999_ms: number;
        /**
         * Nearest-rank 99th percentile: one request in a hundred is slower.
         */
        p99_ms: number;
        status: "available";
      };
  /**
   * Events processed.
   */
  events_processed: number;
  /**
   * Position of this load in the sweep.
   */
  index: number;
  /**
   * Ingress streams the rate applies to, one per ingress station.
   */
  ingress_count: number;
  load: LoadRate4;
  network: PointNetwork;
  /**
   * Per-station summaries in station order.
   */
  stations: PointStation[];
  /**
   * Why the run stopped.
   */
  stop: StopReason | null;
}
/**
 * The conversion to an arrival interval, echoed.
 */
export interface RateConversion {
  /**
   * Requests per hour the interval actually produces, truncated.
   */
  effective_per_hour: number;
  /**
   * Arrival interval handed to the engine: `ceil(unit_ms / value)`.
   */
  interval_ms: number;
  requested: LoadRate3;
  /**
   * The rule that produced the interval, echoed.
   */
  rounding: string;
  /**
   * Milliseconds in the declared unit.
   */
  unit_ms: number;
}
/**
 * The rate the caller declared.
 */
export interface LoadRate3 {
  /**
   * Unit the value is expressed in.
   */
  unit: "per_second" | "per_minute" | "per_hour";
  /**
   * Requests per `unit`. Must be at least one.
   */
  value: number;
}
/**
 * The declared load, echoed.
 */
export interface LoadRate4 {
  /**
   * Unit the value is expressed in.
   */
  unit: "per_second" | "per_minute" | "per_hour";
  /**
   * Requests per `unit`. Must be at least one.
   */
  value: number;
}
/**
 * Network totals.
 */
export interface PointNetwork {
  /**
   * Request-arrivals summed over every station.
   */
  arrivals: number;
  /**
   * Requests that finished their journey.
   */
  completed: number;
  /**
   * Requests still in the system when the run stopped.
   */
  in_system: number;
  /**
   * Requests that entered at an ingress.
   */
  ingress_arrivals: number;
  /**
   * Requests refused at a full queue.
   */
  rejected: number;
  /**
   * Busy time over capacity across the network, in whole per-mille.
   */
  utilisation_permille: number | null;
}
/**
 * Per-station summary of one swept load.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "PointStation".
 */
export interface PointStation {
  /**
   * Requests that arrived at this station.
   */
  arrivals: number;
  /**
   * Requests that completed service here.
   */
  completed: number;
  /**
   * Requests arrived, not completed and not rejected, when the run stopped.
   */
  in_system: number;
  /**
   * Largest waiting-request count observed at this station.
   */
  max_queue_depth: number;
  /**
   * Requests refused here because the queue was full.
   */
  rejected: number;
  /**
   * Station index in the derived model's station order.
   */
  station: number;
  /**
   * Node identifier.
   */
  station_id: string;
  /**
   * Busy time over capacity in whole per-mille, or `None` for a pass-through station.
   */
  utilisation_permille: number | null;
}
/**
 * Run inputs the sweep used, without an arrival interval; each point echoes its own.
 */
export interface CapacityRunInputs {
  /**
   * Width of one declustered reporting bucket, in whole milliseconds.
   */
  bucket_ms: number;
  /**
   * Planned simulated window in whole milliseconds.
   */
  duration_ms: number;
  /**
   * Identifier echoed into the report so a run can be traced to its inputs.
   */
  id: string;
  /**
   * Ingress nodes named explicitly, or empty to derive them from in-degree zero.
   */
  ingress: string[];
  /**
   * Uniform jitter drawn per service, in whole milliseconds.
   */
  jitter_ms: number;
  /**
   * Hard budget on events processed per point.
   */
  max_events: number;
  /**
   * Most stations one request may traverse before its journey is truncated.
   */
  max_hops: number;
  /**
   * Hard budget on simulated time per point.
   */
  max_sim_time_ms: number;
  /**
   * Most trace events retained before the oldest are dropped.
   */
  max_trace_events: number;
  /**
   * Waiting-request bound applied to every non-pass-through station; `None` is unbounded.
   */
  queue_capacity: number | null;
  /**
   * Seed for every random draw. The same graph, inputs and seed replay exactly.
   */
  seed: number;
  /**
   * Service time per node kind. A kind that is absent falls back to the model default.
   */
  service_ms: [NodeKind, number][];
}
/**
 * The crossing load.
 */
export interface LoadRate5 {
  /**
   * Unit the value is expressed in.
   */
  unit: "per_second" | "per_minute" | "per_hour";
  /**
   * Requests per `unit`. Must be at least one.
   */
  value: number;
}
/**
 * Counts over the sweep.
 */
export interface SweepSummary {
  /**
   * Points that reached the observation boundary.
   */
  complete_points: number;
  /**
   * Positions excluded by a processing budget or hop-limited workflow endings.
   */
  incomplete_points: number[];
  /**
   * Points declared and run.
   */
  points: number;
  /**
   * Request-arrivals scheduled across the whole sweep.
   */
  total_scheduled_arrivals: number;
}
/**
 * Lowest load in the sweep.
 */
export interface LoadRate6 {
  /**
   * Unit the value is expressed in.
   */
  unit: "per_second" | "per_minute" | "per_hour";
  /**
   * Requests per `unit`. Must be at least one.
   */
  value: number;
}
/**
 * Amount added to reach each successive load. Must be greater than zero.
 */
export interface LoadRate7 {
  /**
   * Unit the value is expressed in.
   */
  unit: "per_second" | "per_minute" | "per_hour";
  /**
   * Requests per `unit`. Must be at least one.
   */
  value: number;
}
/**
 * One offered load: a value and the unit it is expressed in.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "LoadRate".
 */
export interface LoadRate8 {
  /**
   * Unit the value is expressed in.
   */
  unit: "per_second" | "per_minute" | "per_hour";
  /**
   * Requests per `unit`. Must be at least one.
   */
  value: number;
}
/**
 * One offered load: a value and the unit it is expressed in.
 */
export interface LoadRate9 {
  /**
   * Unit the value is expressed in.
   */
  unit: "per_second" | "per_minute" | "per_hour";
  /**
   * Requests per `unit`. Must be at least one.
   */
  value: number;
}
/**
 * Budgets and thresholds the capacity analysis judges the sweep against.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "AnalysisInputs".
 */
export interface AnalysisInputs1 {
  /**
   * End-to-end p95 latency budget in milliseconds, or `None` for no latency budget.
   */
  latency_budget_ms: number | null;
  /**
   * Most rejections one point may produce, or `None` for no rejection budget.
   */
  rejection_budget: number | null;
  /**
   * How far, in per-mille, a projection may miss its prediction and still match.
   */
  tolerance_permille: number;
  /**
   * Utilisation, in whole per-mille, a station must exceed to be saturated.
   */
  utilisation_threshold_permille: number;
}
/**
 * The transport bounds this boundary declares, echoed so a caller can see them without reading code.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "CapacityBounds".
 */
export interface CapacityBounds1 {
  /**
   * Largest accepted request body, in bytes.
   */
  max_body_bytes: number;
  /**
   * Most declared time buckets.
   */
  max_buckets: number;
  /**
   * Longest declared simulated window, in milliseconds.
   */
  max_duration_ms: number;
  /**
   * Most trace events one request may ask the engine to retain.
   */
  max_retained_trace_events: number;
  /**
   * Most scheduled request-arrivals per point, summed over every ingress.
   */
  max_scheduled_arrivals: number;
  /**
   * Most points one sweep may declare.
   */
  max_sweep_points: number;
  /**
   * Most scheduled request-arrivals across a whole sweep, summed over every point.
   */
  max_sweep_scheduled_arrivals: number;
}
/**
 * The derived model the sweep executed, as the capacity report echoes it.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "CapacityModel".
 */
export interface CapacityModel1 {
  /**
   * The mapping assumptions the base model declared.
   */
  assumptions: string[];
  /**
   * Ingress station indices, in station order.
   */
  ingress: number[];
  /**
   * Ingress node identifiers.
   */
  ingress_ids: string[];
  /**
   * The per-kind capacity parameter table.
   */
  kind_parameters: KindCapacity1[];
  /**
   * What the base model does not model.
   */
  not_modelled: string[];
  /**
   * Stations in station order.
   */
  stations: CapacityStation[];
}
/**
 * Everything one capacity sweep reports.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "CapacityReport".
 */
export interface CapacityReport1 {
  analysis: AnalysisInputs;
  /**
   * Every assumption this analysis adds on top of the mapping's own.
   */
  assumptions: string[];
  /**
   * Contract version of the document that produced the model.
   */
  contract_version: string;
  /**
   * Graph identifier, echoed for provenance.
   */
  graph_id: string;
  /**
   * The derived scaling guidance.
   */
  guidance:
    | {
        /**
         * How guidance is defined.
         */
        definition: string;
        /**
         * Why no guidance was derived.
         */
        reason: string;
        status: "not_applicable";
      }
    | {
        /**
         * Utilisation before the change.
         */
        before_permille: number;
        /**
         * Kind of the binding station.
         */
        binding_kind: string;
        /**
         * Metric that binds.
         */
        binding_metric: string;
        /**
         * Station the constraint binds at.
         */
        binding_station: string;
        /**
         * Candidates, in the order they were derived.
         */
        candidates: Candidate[];
        /**
         * How guidance is defined.
         */
        definition: string;
        inputs: GuidanceInputs;
        /**
         * The arrival interval it converts to.
         */
        interval_ms: number;
        load: LoadRate;
        /**
         * Position of the load the guidance was derived at.
         */
        point_index: number;
        /**
         * Index of the recommended candidate, when one is recommended.
         */
        recommended: number | null;
        /**
         * Why that candidate is recommended.
         */
        recommended_reason: string;
        status: "derived";
        /**
         * Threshold the change must clear.
         */
        threshold_permille: number;
      };
  /**
   * The modelled headroom.
   */
  headroom:
    | {
        /**
         * How headroom is defined.
         */
        definition: string;
        /**
         * The arrival interval the qualifying load converts to.
         */
        interval_ms: number;
        load: LoadRate1;
        /**
         * End-to-end p95 latency the point reported, when it had samples.
         */
        p95_ms: number | null;
        /**
         * Position of the qualifying load in the sweep.
         */
        point_index: number;
        /**
         * Rejections the point reported.
         */
        rejected: number;
        status: "found";
      }
    | {
        /**
         * How headroom is defined.
         */
        definition: string;
        /**
         * The arrival interval it converts to.
         */
        interval_ms: number;
        load: LoadRate2;
        /**
         * End-to-end p95 latency the point reported, when it had samples.
         */
        p95_ms: number | null;
        /**
         * Position of the highest complete load in the sweep.
         */
        point_index: number;
        /**
         * Rejections the point reported.
         */
        rejected: number;
        status: "sweep_exhausted";
      }
    | {
        /**
         * How headroom is defined.
         */
        definition: string;
        /**
         * Points that were complete and therefore considered.
         */
        qualifying_points: number;
        status: "none_qualified";
      };
  model: CapacityModel;
  /**
   * Model version that executed the sweep.
   */
  model_version: string;
  /**
   * What is explicitly not modelled.
   */
  not_modelled: string[];
  /**
   * One result per swept load, in sweep order.
   */
  points: LoadPoint[];
  /**
   * Graph revision, echoed for provenance.
   */
  revision: string;
  run: CapacityRunInputs;
  /**
   * The modelled saturation point.
   */
  saturation:
    | {
        /**
         * Metric that made it binding.
         */
        binding_metric: string;
        /**
         * Station that first exceeded the threshold.
         */
        binding_station: string;
        /**
         * How the crossing is defined.
         */
        definition: string;
        /**
         * The arrival interval the crossing load converts to.
         */
        interval_ms: number;
        load: LoadRate5;
        /**
         * Value the station reported.
         */
        observed_permille: number;
        /**
         * Position of the crossing load in the sweep.
         */
        point_index: number;
        status: "reached";
        /**
         * Threshold the station exceeded.
         */
        threshold_permille: number;
      }
    | {
        /**
         * How the crossing is defined.
         */
        definition: string;
        /**
         * Highest station utilisation any complete point reported.
         */
        highest_observed_permille: number;
        status: "not_reached";
        /**
         * Threshold that was not exceeded.
         */
        threshold_permille: number;
      };
  /**
   * Seed every point used.
   */
  seed: number;
  summary: SweepSummary;
  /**
   * The sweep as declared.
   */
  sweep:
    | {
        /**
         * Number of points. Must be at least one.
         */
        count: number;
        kind: "range";
        start: LoadRate6;
        step: LoadRate7;
      }
    | {
        kind: "explicit";
        /**
         * The declared loads.
         */
        loads: LoadRate8[];
      };
  /**
   * The modelled throughput saturation: where the network stops completing work it is offered.
   */
  throughput_saturation:
    | {
        /**
         * Metric that makes it binding.
         */
        binding_metric: string;
        /**
         * Station the sweep reports as the peak-utilisation station at this load, when one exists.
         */
        binding_station: string | null;
        /**
         * How the saturation is defined.
         */
        definition: string;
        /**
         * The arrival interval the saturation load converts to.
         */
        interval_ms: number;
        load: LoadRate9;
        /**
         * Requests the network completed at this load.
         */
        observed_completed: number;
        /**
         * Position of the saturation load in the sweep.
         */
        point_index: number;
        /**
         * Requests it completed at the load below.
         */
        previous_completed: number;
        status: "reached";
      }
    | {
        /**
         * How the saturation is defined.
         */
        definition: string;
        /**
         * Requests the network completed at the highest complete load.
         */
        highest_observed_completed: number;
        status: "not_reached";
      };
}
/**
 * Run inputs for a capacity sweep: everything [`RunInputs`] carries except the arrival interval,
 * which the load conversion supplies for every point.
 *
 * The interval is deliberately absent rather than silently overridden: a request that declares one
 * is refused as unreadable, so there is no input the caller sends that the analysis ignores.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "CapacityRunInputs".
 */
export interface CapacityRunInputs1 {
  /**
   * Width of one declustered reporting bucket, in whole milliseconds.
   */
  bucket_ms: number;
  /**
   * Planned simulated window in whole milliseconds.
   */
  duration_ms: number;
  /**
   * Identifier echoed into the report so a run can be traced to its inputs.
   */
  id: string;
  /**
   * Ingress nodes named explicitly, or empty to derive them from in-degree zero.
   */
  ingress: string[];
  /**
   * Uniform jitter drawn per service, in whole milliseconds.
   */
  jitter_ms: number;
  /**
   * Hard budget on events processed per point.
   */
  max_events: number;
  /**
   * Most stations one request may traverse before its journey is truncated.
   */
  max_hops: number;
  /**
   * Hard budget on simulated time per point.
   */
  max_sim_time_ms: number;
  /**
   * Most trace events retained before the oldest are dropped.
   */
  max_trace_events: number;
  /**
   * Waiting-request bound applied to every non-pass-through station; `None` is unbounded.
   */
  queue_capacity: number | null;
  /**
   * Seed for every random draw. The same graph, inputs and seed replay exactly.
   */
  seed: number;
  /**
   * Service time per node kind. A kind that is absent falls back to the model default.
   */
  service_ms: [NodeKind, number][];
}
/**
 * Inputs the guidance derived each candidate from.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "GuidanceInputs".
 */
export interface GuidanceInputs1 {
  /**
   * Observation boundary the measurement covers.
   */
  covered_ms: number;
  /**
   * Offered work in per-mille of one server's capacity: `ceil(arrivals * service_ms * 1000 / covered_ms)`.
   */
  offered_work_permille: number;
  parameters: KindCapacity;
  /**
   * Servers the model declares for the binding station.
   */
  servers: number;
  /**
   * Service time the model declares for the binding station.
   */
  service_ms: number;
  /**
   * Station-arrivals the binding point measured.
   */
  station_arrivals: number;
}
/**
 * Network totals for one swept load.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "PointNetwork".
 */
export interface PointNetwork1 {
  /**
   * Request-arrivals summed over every station.
   */
  arrivals: number;
  /**
   * Requests that finished their journey.
   */
  completed: number;
  /**
   * Requests still in the system when the run stopped.
   */
  in_system: number;
  /**
   * Requests that entered at an ingress.
   */
  ingress_arrivals: number;
  /**
   * Requests refused at a full queue.
   */
  rejected: number;
  /**
   * Busy time over capacity across the network, in whole per-mille.
   */
  utilisation_permille: number | null;
}
/**
 * The conversion of one offered rate into the arrival interval the engine takes.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "RateConversion".
 */
export interface RateConversion1 {
  /**
   * Requests per hour the interval actually produces, truncated.
   */
  effective_per_hour: number;
  /**
   * Arrival interval handed to the engine: `ceil(unit_ms / value)`.
   */
  interval_ms: number;
  requested: LoadRate3;
  /**
   * The rule that produced the interval, echoed.
   */
  rounding: string;
  /**
   * Milliseconds in the declared unit.
   */
  unit_ms: number;
}
/**
 * A typed refusal. It never carries metrics.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "Refusal".
 */
export interface Refusal1 {
  /**
   * Name of the transport cap that applied, when one did.
   */
  cap?: string;
  /**
   * Stable discriminator.
   */
  code:
    | "validator_rejected"
    | "no_nodes"
    | "no_ingress"
    | "unknown_ingress"
    | "ingress_without_route"
    | "too_many_stations"
    | "too_many_routes"
    | "unresolvable_route"
    | "zero_servers"
    | "too_many_servers"
    | "too_much_ingress"
    | "run_input_out_of_bounds"
    | "duration_over_limit"
    | "arrivals_over_limit"
    | "trace_events_over_limit"
    | "buckets_over_limit"
    | "engine_refused"
    | "unparseable"
    | "sweep_empty"
    | "sweep_over_limit"
    | "sweep_arrivals_over_limit"
    | "zero_rate"
    | "zero_step"
    | "rate_out_of_bounds"
    | "sweep_not_increasing"
    | "threshold_out_of_bounds"
    | "tolerance_out_of_bounds"
    | "no_budget_declared";
  /**
   * Offending run input, when a run input is at fault.
   */
  field?: string;
  /**
   * Value the cap allows.
   */
  limit?: number;
  /**
   * Human-readable reason.
   */
  message: string;
  /**
   * Value the request asked for.
   */
  observed?: number;
  /**
   * Validator failures, when the validator is what refused the document.
   */
  validator_errors?: ValidatorFailure[];
}
/**
 * Counts over the sweep, so a caller can see how many points the analysis used.
 *
 * This interface was referenced by `CapacityResponse`'s JSON-Schema
 * via the `definition` "SweepSummary".
 */
export interface SweepSummary1 {
  /**
   * Points that reached the observation boundary.
   */
  complete_points: number;
  /**
   * Positions excluded by a processing budget or hop-limited workflow endings.
   */
  incomplete_points: number[];
  /**
   * Points declared and run.
   */
  points: number;
  /**
   * Request-arrivals scheduled across the whole sweep.
   */
  total_scheduled_arrivals: number;
}
