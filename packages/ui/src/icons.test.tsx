import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Icon, ICON_NAMES } from "./icons";

/**
 * The icon set's own contract.
 *
 * Everything here is a rule from `docs/02-ui/DESIGN_STANDARD.md` that a reader of the source cannot check
 * by eye across seventy names: one SVG per concept, `currentColor` only, outline by default with fill
 * marking a control, and a stroke weight the caller can match to the adjacent text.
 */
describe("the icon set", () => {
  it("draws every name in the list as a 24x24 svg with at least one path", () => {
    for (const name of ICON_NAMES) {
      const { container, unmount } = render(<Icon name={name} />);
      const svg = container.querySelector("svg");
      expect(svg, name).not.toBeNull();
      expect(svg?.getAttribute("viewBox"), name).toBe("0 0 24 24");
      expect(svg?.querySelectorAll("path").length ?? 0, name).toBeGreaterThan(0);
      unmount();
    }
  });

  it("recolours with currentColor and never carries a colour of its own", () => {
    for (const name of ICON_NAMES) {
      const { container, unmount } = render(<Icon name={name} />);
      const svg = container.querySelector("svg");
      expect(svg?.getAttribute("stroke"), name).toBe("currentColor");
      expect(svg?.getAttribute("fill"), name).toBe("none");
      for (const path of container.querySelectorAll("path")) {
        // Outline by default, `currentColor` when a path marks a control. Nothing else, ever.
        expect(["none", "currentColor"], `${name} path fill`).toContain(path.getAttribute("fill"));
      }
      expect(container.innerHTML, name).not.toMatch(/#[0-9a-fA-F]{3,8}\b|oklch\(|rgba?\(/);
      unmount();
    }
  });

  it("defaults to 1.5 and takes a stroke weight matched to the adjacent text", () => {
    const { container, unmount } = render(<Icon name="service" />);
    expect(container.querySelector("svg")?.getAttribute("stroke-width")).toBe("1.5");
    unmount();
    const heavier = render(<Icon name="service" strokeWidth={2} />);
    expect(heavier.container.querySelector("svg")?.getAttribute("stroke-width")).toBe("2");
  });

  it("is decorative unless it is the only label", () => {
    const decorative = render(<Icon name="database" />);
    expect(decorative.container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(decorative.container.querySelector("svg")?.getAttribute("aria-label")).toBeNull();

    const labelled = render(<Icon name="database" label="Database" />);
    expect(labelled.container.querySelector("svg")?.getAttribute("role")).toBe("img");
    expect(labelled.container.querySelector("svg")?.getAttribute("aria-label")).toBe("Database");
  });

  it("fills the play triangle and nudges it 2px, and fills only the triangle in `present`", () => {
    const play = render(<Icon name="play" />);
    const playPaths = [...play.container.querySelectorAll("path")];
    expect(playPaths[0]?.getAttribute("fill")).toBe("currentColor");
    expect(play.container.querySelector("svg")?.style.transform).toBe("translateX(2px)");

    const present = render(<Icon name="present" />);
    const presentPaths = [...present.container.querySelectorAll("path")];
    expect(presentPaths).toHaveLength(2);
    // The frame stays an outline; filling it as well would produce a solid block.
    expect(presentPaths[0]?.getAttribute("fill")).toBe("none");
    expect(presentPaths[1]?.getAttribute("fill")).toBe("currentColor");
  });
});
