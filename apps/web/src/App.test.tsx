import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "./App";

function stubFetchReachable() {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok", service: "visulog-api", version: "0.0.0" }),
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("App", () => {
  it("renders the workbench landmarks with explicit empty states", () => {
    stubFetchReachable();
    render(<App />);

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "VisuLog" })).toBeInTheDocument();

    for (const region of ["System tree", "Canvas", "Inspector", "Causal timeline"]) {
      expect(screen.getByRole("heading", { name: region })).toBeInTheDocument();
    }

    expect(screen.getAllByText(/^Empty\./)).toHaveLength(4);
  });

  it("reports an unavailable API in text rather than color alone", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connection refused")));
    render(<App />);

    expect(await screen.findByText(/API unavailable: connection refused/)).toBeInTheDocument();
  });

  it("confirms the reached service in text", async () => {
    stubFetchReachable();
    render(<App />);

    expect(await screen.findByText(/API reached: visulog-api v0\.0\.0/)).toBeInTheDocument();
  });
});
