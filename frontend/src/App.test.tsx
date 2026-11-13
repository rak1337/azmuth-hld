import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "./App";

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});

describe("flow-first Design workspace", () => {
  it("starts with a canvas and keeps the searchable component drawer collapsible", () => {
    render(<App />);
    expect(document.querySelector(".react-flow")).not.toBeNull();
    expect(screen.getByTestId("stress-headline")).toBeInTheDocument();
    expect(screen.getByTestId("component-library")).not.toBeVisible();
    fireEvent.click(within(screen.getByRole("toolbar", { name: "Drawing tools" })).getByRole("button", { name: "Components" }));
    expect(screen.getByTestId("component-library")).toBeVisible();
    expect(screen.getByTestId("library-add-service")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("library-search"), { target: { value: "vector" } });
    expect(screen.getByTestId("library-add-vector_store")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close component library" }));
    expect(screen.getByTestId("component-library")).not.toBeVisible();
  });

  it("keeps a stored light or dark pick and flips it with one click", () => {
    window.localStorage.setItem("azmuth-hld.theme", "light");
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe("light");
    fireEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("azmuth-hld.theme")).toBe("dark");
  });

  it("adds with a default name, renames later inline, and undoes the rename", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Add components/ }));
    fireEvent.click(screen.getByTestId("library-add-service"));
    const name = screen.getByRole("button", { name: "Service 1" });
    expect(name).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Component name" })).toBeNull();
    expect(screen.queryByLabelText("Relationship to")).toBeNull();
    expect(screen.queryByTestId("selection-overlay")).toBeNull();
    fireEvent.keyDown(name, { key: " ", code: "Space" });
    const input = screen.getByRole("textbox", { name: "Component name" });
    fireEvent.change(input, { target: { value: "Orders API" } });
    fireEvent.blur(input);
    expect(screen.getByRole("button", { name: "Orders API" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Service 1" })).toBeInTheDocument());
  });

  it("keeps developer prose off the product surface", () => {
    render(<App />);
    const text = document.body.textContent ?? "";
    for (const forbidden of ["JSON Schema", "spike", "no HTTP route"]) expect(text).not.toContain(forbidden);
    expect(text).not.toMatch(/x\s*=\s*-?\d+,\s*y\s*=\s*-?\d+/);
  });

  it("does not silently apply an example when domain validation is unavailable", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("load-example"));
  fireEvent.click(within(screen.getByTestId("component-library")).getByRole("button", { name: /Web service example/ }));
    expect(await screen.findByText("Validation unavailable, so nothing was applied")).toBeInTheDocument();
    expect(document.querySelectorAll(".react-flow__node")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Apply unverified" }));
    await waitFor(() => expect(document.querySelectorAll(".react-flow__node")).toHaveLength(8));
    expect(screen.getByText("10 relationships")).toBeInTheDocument();
  });
});
