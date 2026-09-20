/**
 * Bootstrap health client.
 *
 * This narrow shape is deliberately local and provisional: ADR-0003 requires transport types to be
 * generated from a reviewed versioned contract, and no generator is selected yet. It must be deleted
 * and replaced by generated types when GRAPH-001 resolves that decision.
 */

/** Result of a liveness probe, including a text message for every outcome. */
export type HealthState =
  | { kind: "loading" }
  | { kind: "ok"; service: string; version: string }
  | { kind: "error"; message: string };

/** Validates an unknown payload against the documented bootstrap shape. */
export function parseHealth(value: unknown): HealthState | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (
    record["status"] !== "ok" ||
    typeof record["service"] !== "string" ||
    typeof record["version"] !== "string"
  ) {
    return null;
  }
  return { kind: "ok", service: record["service"], version: record["version"] };
}

/** Probes the API through the dev-server proxy and never throws. */
export async function fetchHealth(signal?: AbortSignal): Promise<HealthState> {
  try {
    const response = await fetch("/api/health", {
      headers: { accept: "application/json" },
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) {
      return { kind: "error", message: `unexpected HTTP status ${response.status}` };
    }
    const parsed = parseHealth(await response.json());
    return parsed ?? { kind: "error", message: "unexpected response shape" };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return { kind: "loading" };
    }
    return {
      kind: "error",
      message: error instanceof Error ? error.message : "request failed",
    };
  }
}
