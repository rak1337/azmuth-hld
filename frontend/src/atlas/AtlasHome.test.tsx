import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AtlasHome } from "./AtlasHome";

const handlers = () => ({
  onJourney: vi.fn(),
  onOpenSystem: vi.fn(),
  onAddComponents: vi.fn(),
  onBrowseExamples: vi.fn(),
  onOpenSaved: vi.fn(),
});

describe("the console", () => {
  it("starts on the first example and fills the pad from another", () => {
    render(<AtlasHome {...handlers()} />);
    const pad = screen.getByTestId<HTMLTextAreaElement>("notation-text");
    expect(pad.value).toContain("->");
    expect(screen.getByTestId("atlas-web-service")).toHaveAttribute("aria-pressed", "true");
    const other = screen.getAllByRole("button", { pressed: false }).find((button) => button.dataset.testid?.startsWith("atlas-"));
    if (other === undefined) throw new Error("expected a second example");
    const first = pad.value;
    fireEvent.click(other);
    expect(other).toHaveAttribute("aria-pressed", "true");
    expect(pad.value).toContain("->");
    expect(pad.value).not.toBe(first);
  });

  it("says which line it cannot use, once typing settles", async () => {
    render(<AtlasHome {...handlers()} />);
    fireEvent.change(screen.getByTestId("notation-text"), { target: { value: "users -> api -> db\napi -flies-> db" } });
    expect(screen.getByTestId("atlas-web-service")).toHaveAttribute("aria-pressed", "false");
    await waitFor(() => { expect(screen.getByTestId("notation-problems")).toHaveTextContent(/line 2.*-flies->/); });
    expect(screen.getByTestId("notation-text")).toHaveAttribute("aria-invalid", "true");
  });

  it("asks for a system when the pad is empty, and offers nothing to run", async () => {
    render(<AtlasHome {...handlers()} />);
    fireEvent.change(screen.getByTestId("notation-text"), { target: { value: "" } });
    await waitFor(() => { expect(screen.getByTestId("stress-headline")).toHaveTextContent("what are we building?"); });
    expect(screen.getByTestId("stress-open")).toBeDisabled();
    expect(screen.getByTestId("stress-edit")).toBeDisabled();
  });

  it("opens what was written, not the example it started from", async () => {
    const props = handlers();
    render(<AtlasHome {...props} />);
    fireEvent.change(screen.getByTestId("notation-text"), { target: { value: "users -> checkout x2 -> orders db" } });
    await waitFor(() => { expect(screen.getByTestId("stress-headline")).not.toHaveTextContent("what are we building?"); });
    await waitFor(() => {
      fireEvent.click(screen.getByTestId("stress-edit"));
      const graph = props.onOpenSystem.mock.lastCall?.[0]?.graph as { nodes: { label: string; configuration: unknown }[] } | undefined;
      expect(graph?.nodes.map((node) => node.label)).toEqual(["users", "checkout", "orders db"]);
    });
  });
});
