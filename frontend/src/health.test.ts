import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchHealth, parseHealth } from "./health";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseHealth", () => {
  it("accepts the documented bootstrap shape", () => {
    expect(parseHealth({ status: "ok", service: "azmuth-hld-api", version: "0.0.0" })).toEqual({
      kind: "ok",
      service: "azmuth-hld-api",
      version: "0.0.0",
    });
  });

  it("rejects unknown, partial and non-object payloads", () => {
    expect(parseHealth(null)).toBeNull();
    expect(parseHealth("ok")).toBeNull();
    expect(parseHealth({ status: "degraded", service: "x", version: "1" })).toBeNull();
    expect(parseHealth({ status: "ok", service: "x" })).toBeNull();
    expect(parseHealth({ status: "ok", service: "x", version: 1 })).toBeNull();
  });
});

describe("fetchHealth", () => {
  it("returns an ok state for a valid payload", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ status: "ok", service: "azmuth-hld-api", version: "0.0.0" }),
      }),
    );

    await expect(fetchHealth()).resolves.toEqual({
      kind: "ok",
      service: "azmuth-hld-api",
      version: "0.0.0",
    });
  });

  it("reports a non-OK HTTP status as an error with text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) }));

    await expect(fetchHealth()).resolves.toEqual({
      kind: "error",
      message: "unexpected HTTP status 503",
    });
  });

  it("reports a transport failure as an error with text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connection refused")));

    await expect(fetchHealth()).resolves.toEqual({
      kind: "error",
      message: "connection refused",
    });
  });
});
