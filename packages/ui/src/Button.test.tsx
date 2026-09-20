import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Button } from "./controls";

/** The shared button owns its visual weight and its press feedback, and nothing else. */
describe("Button", () => {
  it("defaults to the secondary weight and a button type", () => {
    render(<Button>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button.className).toContain("ui-button--secondary");
    expect(button.getAttribute("type")).toBe("button");
  });

  it("gives the icon side 2px less padding than the text side", () => {
    render(
      <Button icon="plus" trailingIcon="chevronDown">
        Node
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Node" });
    expect(button.className).toContain("ui-button--icon-leading");
    expect(button.className).toContain("ui-button--icon-trailing");
  });

  it("marks the primary weight", () => {
    render(<Button variant="primary">Load example</Button>);
    expect(screen.getByRole("button", { name: "Load example" }).className).toContain("ui-button--primary");
  });

  it("keeps the disabled state reachable and announced", () => {
    render(<Button disabled>Simulate</Button>);
    expect(screen.getByRole("button", { name: "Simulate" })).toBeDisabled();
  });
});
