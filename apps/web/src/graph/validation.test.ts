import { afterEach, describe, expect, it, vi } from "vitest";

import type { Graph, ValidationReport } from "@azmuth-hld/contracts";

import {
  VALIDATE_ENDPOINT,
  describeError,
  summariseErrors,
  validateWithDomain,
} from "./validation";

const graph = {
  schema_version: "0.1.0",
  graph_id: "graph-test",
  revision: "rev-0001",
  nodes: [],
  edges: [],
  provenance: {},
} as unknown as Graph;

function report(outcome: ValidationReport["outcome"], errors: ValidationReport["errors"] = []) {
  return {
    report_version: "0.1.0",
    contract_version_seen: outcome === "unparseable" ? null : "0.1.0",
    outcome,
    errors,
  } satisfies ValidationReport;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("validateWithDomain", () => {
  it("reports a valid verdict and posts to the boundary", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => report("valid"),
    });
    vi.stubGlobal("fetch", fetchMock);

    const verdict = await validateWithDomain(graph);

    expect(verdict.kind).toBe("valid");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(VALIDATE_ENDPOINT);
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify(graph));
  });

  it("reports an invalid verdict with the reasons", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () =>
          report("invalid", [
            { code: "DUPLICATE_ID", path: "/nodes/1/id", message: "duplicate" },
          ]),
      }),
    );

    const verdict = await validateWithDomain(graph);

    expect(verdict.kind).toBe("invalid");
    if (verdict.kind === "invalid") {
      expect(summariseErrors(verdict.report)).toContain("DUPLICATE_ID (/nodes/1/id)");
    }
  });

  it("treats an unparseable report as a rejection, not as validity", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () =>
          report("unparseable", [
            { code: "MALFORMED_DOCUMENT", path: "/", message: "could not be read" },
          ]),
      }),
    );

    const verdict = await validateWithDomain(graph);

    expect(verdict.kind).toBe("invalid");
  });

  it("reports unreachable on a transport failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connection refused")));

    const verdict = await validateWithDomain(graph);

    expect(verdict.kind).toBe("unreachable");
    if (verdict.kind === "unreachable") {
      expect(verdict.message).toContain("connection refused");
    }
  });

  it("reports unreachable on a framing failure such as 413", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 413 }));

    const verdict = await validateWithDomain(graph);

    expect(verdict.kind).toBe("unreachable");
    if (verdict.kind === "unreachable") {
      expect(verdict.message).toContain("413");
    }
  });

  it.each([
    [{ outcome: "valid" }, "invalid report"],
    [{ ...report("valid"), report_version: "9.0.0" }, "inconsistent report"],
    [{ ...report("valid"), contract_version_seen: "0.2.0" }, "inconsistent report"],
    [{ ...report("valid"), errors: [{ code: "DUPLICATE_ID", path: "/nodes/1/id", message: "duplicate" }] }, "inconsistent report"],
    [{ ...report("invalid"), errors: [] }, "inconsistent report"],
  ])("treats malformed or contradictory HTTP-200 validation reports as unknown", async (payload, reason) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => payload }));

    const verdict = await validateWithDomain(graph);

    expect(verdict.kind).toBe("unreachable");
    if (verdict.kind === "unreachable") {
      expect(verdict.message).toContain(reason);
    }
  });
});

describe("error descriptions", () => {
  it("names a rule and a path without values", () => {
    expect(describeError({ code: "DANGLING_EDGE", path: "/edges/0/target", message: "x" })).toBe(
      "DANGLING_EDGE (/edges/0/target)",
    );
  });

  it("bounds the summary and counts the rest", () => {
    const many = Array.from({ length: 5 }, (_unused, index) => ({
      code: "DUPLICATE_ID" as const,
      path: `/nodes/${String(index)}/id`,
      message: "duplicate",
    }));

    const summary = summariseErrors(report("invalid", many), 2);
    expect(summary).toContain("and 3 more");
  });
});
