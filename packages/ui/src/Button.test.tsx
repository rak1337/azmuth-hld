import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "./Button";

describe("Button", () => {
  it("renders its label and defaults to a non-submitting button", () => {
    render(<Button>Add node</Button>);

    const button = screen.getByRole("button", { name: "Add node" });
    expect(button).toHaveAttribute("type", "button");
  });

  it("forwards its accessible name and click handler", () => {
    const onClick = vi.fn();
    render(
      <Button aria-label="Delete selected node" onClick={onClick}>
        Delete
      </Button>,
    );

    screen.getByRole("button", { name: "Delete selected node" }).click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
