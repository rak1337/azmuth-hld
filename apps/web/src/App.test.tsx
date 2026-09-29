import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { App } from "./App";

/**
 * Surface-level tests for the rebuilt workbench.
 *
 * These assert outcomes a person would notice, not the wording of the audit trail the previous surface
 * produced: the canvas exists, something can be created, refusals are explained, and no developer prose
 * leaks onto the product.
 */
beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});

/** Opens the command palette, which is where the component vocabulary lives. */
function openPalette(): void {
  fireEvent.click(screen.getByTestId("open-palette"));
}

describe("workbench", () => {
  it("mounts the canvas, a way in, and the whole vocabulary behind one search box", () => {
    render(<App />);

    // Criterion 1: the canvas exists at zero nodes. The previous surface rendered a paragraph instead.
    expect(document.querySelector(".react-flow")).not.toBeNull();
    expect(screen.getByTestId("canvas-host")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Design the path. See the pressure." })).toBeInTheDocument();
    expect(screen.getByTestId("load-example")).toBeInTheDocument();
    // A first-time visitor is one click from a real architecture, which is what the competing drawing
    // tools ship and what an empty rectangle is not.
    expect(screen.getByTestId("template-picker")).toBeInTheDocument();
    expect(screen.getByTestId("template-list").querySelectorAll("button").length).toBe(6);

    // Criterion 5 of UI-005: no permanent palette rail. The vocabulary is one search box away.
    expect(screen.queryByTestId("palette-filter")).toBeNull();
    openPalette();
    for (const kind of ["Service", "Worker", "Database", "Cache", "Queue", "Load balancer", "External"]) {
      expect(screen.getByRole("button", { name: kind })).toBeInTheDocument();
    }
    expect(screen.getByTestId("palette-count").textContent).toContain("34 of 34");
    expect(screen.getByTestId("palette-relationships").querySelectorAll("button").length).toBe(16);
  });

  it("defaults to dark and remembers a switch to light", async () => {
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe("dark");

    fireEvent.click(screen.getByTestId("theme-toggle"));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(window.localStorage.getItem("azmuth-hld.theme")).toBe("light");
    // The label states the theme in words, so the swap is not carried by the icon change alone.
    expect(screen.getByTestId("theme-toggle").textContent).toContain("Light");
  });

  it("adds a component from the palette and opens it in the selection overlay", () => {
    render(<App />);
    openPalette();
    fireEvent.click(screen.getByRole("button", { name: "Service" }));

    expect(screen.getAllByText("Service 1").length).toBeGreaterThan(0);
    expect(screen.getByText("1 components")).toBeInTheDocument();
    // The inspector is an overlay on the selection, not a permanent rail.
    expect(screen.getByTestId("selection-overlay")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Kind")).toBeInTheDocument();
    // The palette can still add more; a node is not a dead end.
    openPalette();
    fireEvent.click(screen.getByRole("button", { name: "Database" }));
    expect(screen.getByText("2 components")).toBeInTheDocument();
  });

  it("keeps developer prose off the product surface", () => {
    render(<App />);
    const text = document.body.textContent ?? "";
    for (const forbidden of ["JSON Schema", "spike", "no HTTP route"]) {
      expect(text).not.toContain(forbidden);
    }
    // Coordinate narration is not a product message.
    expect(text).not.toMatch(/x\s*=\s*-?\d+,\s*y\s*=\s*-?\d+/);
  });

  it("holds the example back while the validator is unreachable, then applies it only when accepted", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("load-example"));

    const toast = await screen.findByText("Validation unavailable, so nothing was applied");
    expect(toast).toBeInTheDocument();
    // Three-state discipline: an unknown answer is not acceptance, so nothing was loaded yet.
    expect(screen.queryByText("8 components")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Apply unverified" }));
    await waitFor(() => {
      expect(screen.getByText("8 components")).toBeInTheDocument();
    });
    expect(screen.getByText("10 relationships")).toBeInTheDocument();
  });

  it("offers a keyboard-only path from a node to a relationship", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("load-example"));
    fireEvent.click(await screen.findByRole("button", { name: "Apply unverified" }));
    await waitFor(() => expect(screen.getByText("8 components")).toBeInTheDocument());

    // Select the queue from the command palette, which is where the system tree went.
    openPalette();
    fireEvent.click(screen.getByTestId("palette-station-queue"));
    const target = screen.getByLabelText("Relationship to");
    fireEvent.change(target, { target: { value: "replica" } });

    // queue to database permits nothing, so the surface says so instead of offering a broken action.
    expect(screen.getByText(/No relationship is permitted from Queue to Database/)).toBeInTheDocument();
  });

  it("explains a refused relationship rather than silently doing nothing", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("load-example"));
    fireEvent.click(await screen.findByRole("button", { name: "Apply unverified" }));
    await waitFor(() => expect(screen.getByText("8 components")).toBeInTheDocument());

    // The example already has api -> cache, so this pair is reachable and refused as a duplicate.
    openPalette();
    fireEvent.click(screen.getByTestId("palette-station-api"));
    fireEvent.change(screen.getByLabelText("Relationship to"), { target: { value: "cache" } });

    const refusal = await screen.findByText(/already relates to/);
    expect(refusal.textContent).toContain("Application tier");
    expect(refusal.textContent).toContain("Session cache");
    expect(refusal.textContent).toContain("`reads from`");
    expect(screen.getByRole("button", { name: "Add relationship" })).toBeDisabled();
  });

  it("deletes a selection and can undo it", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("load-example"));
    fireEvent.click(await screen.findByRole("button", { name: "Apply unverified" }));
    await waitFor(() => expect(screen.getByText("8 components")).toBeInTheDocument());

    openPalette();
    fireEvent.click(screen.getByTestId("palette-station-queue"));
    fireEvent.click(screen.getByRole("button", { name: "Delete component" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete component" }));

    await waitFor(() => expect(screen.getByText("7 components")).toBeInTheDocument());
    expect(screen.getByText("8 relationships")).toBeInTheDocument();

    // Undo is a command in the palette now, not a permanent toolbar button.
    openPalette();
    fireEvent.click(screen.getByTestId("command-undo"));
    await waitFor(() => expect(screen.getByText("8 components")).toBeInTheDocument());
    expect(screen.getByText("10 relationships")).toBeInTheDocument();
  });
});
