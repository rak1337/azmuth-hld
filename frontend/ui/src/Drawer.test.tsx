import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Drawer } from "./surfaces";

describe("Drawer", () => {
  it("keeps focus where it is when the parent re-renders with a new onClose", () => {
    const { rerender } = render(
      <Drawer open title="Run" onClose={() => undefined}>
        <input aria-label="Seed" />
      </Drawer>,
    );
    const seed = screen.getByLabelText("Seed");
    seed.focus();
    rerender(
      <Drawer open title="Run" onClose={() => undefined}>
        <input aria-label="Seed" />
      </Drawer>,
    );
    expect(document.activeElement).toBe(seed);
  });

  it("closes once on Escape and keeps the key from listeners behind it", () => {
    const onClose = vi.fn();
    const behind = vi.fn();
    window.addEventListener("keydown", behind);
    render(
      <Drawer open title="Run" onClose={onClose}>
        <p>body</p>
      </Drawer>,
    );
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    window.removeEventListener("keydown", behind);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(behind).not.toHaveBeenCalled();
  });

  it("only the topmost of two drawers answers Escape", () => {
    const lower = vi.fn();
    const upper = vi.fn();
    render(
      <>
        <Drawer open title="Lower" onClose={lower}>
          <p>lower</p>
        </Drawer>
        <Drawer open title="Upper" onClose={upper}>
          <p>upper</p>
        </Drawer>
      </>,
    );
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(upper).toHaveBeenCalledTimes(1);
    expect(lower).not.toHaveBeenCalled();
  });
});
