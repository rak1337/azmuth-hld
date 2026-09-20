import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

describe("workbench", () => {
  it("mounts the canvas, the palette and a way in on a fresh document", () => {
    render(<App />);

    // Criterion 1: the canvas exists at zero nodes. The previous surface rendered a paragraph instead.
    expect(document.querySelector(".react-flow")).not.toBeNull();
    expect(screen.getByTestId("canvas-host")).toBeInTheDocument();
    expect(screen.getByText("Start a system")).toBeInTheDocument();

    for (const kind of ["Service", "Worker", "Database", "Cache", "Queue", "Load balancer", "External"]) {
      expect(screen.getByRole("button", { name: kind })).toBeInTheDocument();
    }
    expect(screen.getByTestId("load-example")).toBeInTheDocument();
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

  it("adds a component from the palette and opens it in the inspector", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Service" }));

    expect(screen.getAllByText("Service 1").length).toBeGreaterThan(0);
    expect(screen.getByText("Components · 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Kind")).toBeInTheDocument();
    // The palette can still add more; a node is not a dead end.
    fireEvent.click(screen.getByRole("button", { name: "Database" }));
    expect(screen.getByText("Components · 2")).toBeInTheDocument();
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

    const toast = await screen.findByText("Validator unreachable, so nothing was applied");
    expect(toast).toBeInTheDocument();
    // Three-state discipline: an unknown answer is not acceptance, so nothing was loaded yet.
    expect(screen.queryByText("Components · 8")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Apply unverified" }));
    await waitFor(() => {
      expect(screen.getByText("Components · 8")).toBeInTheDocument();
    });
    expect(screen.getByText("Relationships · 10")).toBeInTheDocument();
  });

  it("offers a keyboard-only path from a node to a relationship", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("load-example"));
    fireEvent.click(await screen.findByRole("button", { name: "Apply unverified" }));
    await waitFor(() => expect(screen.getByText("Components · 8")).toBeInTheDocument());

    // Select the queue from the tree, which is the accessible path to the document.
    fireEvent.click(within(screen.getByRole("list", { name: /Components/ })).getByRole("button", { name: /Job queue/ }));
    const target = screen.getByLabelText("Relationship to");
    fireEvent.change(target, { target: { value: "replica" } });

    // queue to database permits nothing, so the surface says so instead of offering a broken action.
    expect(screen.getByText(/No relationship is permitted from Queue to Database/)).toBeInTheDocument();
  });

  it("explains a refused relationship rather than silently doing nothing", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("load-example"));
    fireEvent.click(await screen.findByRole("button", { name: "Apply unverified" }));
    await waitFor(() => expect(screen.getByText("Components · 8")).toBeInTheDocument());

    // The example already has api -> cache, so this pair is reachable and refused as a duplicate.
    fireEvent.click(within(screen.getByRole("list", { name: /Components/ })).getByRole("button", { name: /Application tier/ }));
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
    await waitFor(() => expect(screen.getByText("Components · 8")).toBeInTheDocument());

    fireEvent.click(within(screen.getByRole("list", { name: /Components/ })).getByRole("button", { name: /Job queue/ }));
    fireEvent.click(screen.getByRole("button", { name: "Delete component" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete component" }));

    await waitFor(() => expect(screen.getByText("Components · 7")).toBeInTheDocument());
    expect(screen.getByText("Relationships · 8")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(screen.getByText("Components · 8")).toBeInTheDocument());
    expect(screen.getByText("Relationships · 10")).toBeInTheDocument();
  });
});
