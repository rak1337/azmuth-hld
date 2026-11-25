/**
 * A cost estimate from engine-reported instance counts and prices the reader enters.
 *
 * The engine does not simulate cost. What it does report is how many instances each component ran: the
 * declared servers, or the time-weighted mean when autoscaling moved them. This module multiplies those
 * counts by an hourly price per kind. The default prices are round placeholders, labelled as
 * assumptions everywhere they appear, and exist so the table is not empty before the reader edits them.
 */

import type { SimulationReport } from "../sim/types";

export const HOURS_PER_MONTH = 730;

/** Placeholder $/instance-hour by kind. Not a quote from any provider. */
export const DEFAULT_PRICES: Readonly<Record<string, number>> = {
  service: 0.1,
  worker: 0.1,
  database: 0.5,
  cache: 0.15,
  queue: 0.05,
  load_balancer: 0.025,
  application_load_balancer: 0.025,
  network_load_balancer: 0.025,
  api_gateway: 0.035,
  external: 0,
  external_system: 0,
  web_client: 0,
  mobile_client: 0,
};

/** The price used for a kind the table does not list. */
export const FALLBACK_PRICE = 0.1;

export type Prices = Readonly<Record<string, number>>;

export interface CostRow {
  readonly stationId: string;
  readonly kind: string;
  /** Mean instances over the run; fractional when autoscaling changed the count. */
  readonly instances: number;
  readonly pricePerHour: number;
  readonly monthly: number;
  readonly scaled: boolean;
}

export interface CostEstimate {
  readonly rows: readonly CostRow[];
  readonly monthly: number;
  /** Dollars per million completed requests at this run's completion rate, or null with none. */
  readonly perMillion: number | null;
}

export function priceFor(prices: Prices, kind: string): number {
  return prices[kind] ?? DEFAULT_PRICES[kind] ?? FALLBACK_PRICE;
}

export function estimateCost(report: SimulationReport, prices: Prices): CostEstimate {
  const servers = new Map(report.model.stations.map((station) => [station.id, station.servers]));
  const rows = report.stations.map((station): CostRow => {
    const scaled = station.autoscaling !== null && station.autoscaling !== undefined;
    const instances = station.pass_through
      ? 0
      : scaled
        ? station.autoscaling!.mean_servers_milli / 1000
        : (servers.get(station.station_id) ?? 1);
    const pricePerHour = priceFor(prices, station.kind);
    return {
      stationId: station.station_id,
      kind: station.kind,
      instances,
      pricePerHour,
      monthly: instances * pricePerHour * HOURS_PER_MONTH,
      scaled,
    };
  });
  const monthly = rows.reduce((sum, row) => sum + row.monthly, 0);
  const durationMs = report.model.run.duration_ms;
  const completedPerMonth = durationMs > 0 ? (report.network.completed / durationMs) * HOURS_PER_MONTH * 3_600_000 : 0;
  return { rows, monthly, perMillion: completedPerMonth > 0 ? (monthly / completedPerMonth) * 1_000_000 : null };
}

export function formatDollars(value: number): string {
  if (value >= 100) return `$${Math.round(value).toLocaleString()}`;
  return `$${value.toFixed(2)}`;
}
