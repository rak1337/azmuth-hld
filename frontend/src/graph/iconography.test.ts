import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { ICON_NAMES } from "@azmuth-hld/ui";

import {
  FAMILY_COLOR_VAR,
  FAMILY_ICON,
  FAMILY_LABELS,
  FAMILY_MEMBERS,
  FAMILY_SOFT_VAR,
  NODE_FAMILIES,
  NODE_KIND_ICONS,
} from "./families";
import { NODE_KINDS } from "./model";

/**
 * The iconography gate.
 *
 * The claim UI-006 has to make measurable is "a WAF, a vector store and a training job never read as the
 * same grey card". Three things have to hold for that, and each is asserted here rather than asserted in
 * prose:
 *
 * 1. every kind in the contract carries exactly one glyph, and no two kinds carry the same one;
 * 2. every family carries a hue and a soft hue, in both themes, and the eight hues are far enough apart
 *    to be told apart at a glance;
 * 3. one icon library: every picture on the surface is drawn by `Icon`, with a named exception for the
 *    four places that draw *data* (a sparkline, an edge marker, a traffic overlay) rather than an icon.
 */

const REPO_ROOT = resolve(process.cwd(), "..");

describe("kind glyphs", () => {
  it("gives every kind in the contract a glyph, and no two kinds the same glyph", () => {
    const assigned = NODE_KINDS.map((kind) => [kind, NODE_KIND_ICONS[kind]] as const);
    expect(assigned).toHaveLength(34);

    const byGlyph = new Map<string, string[]>();
    for (const [kind, glyph] of assigned) {
      byGlyph.set(glyph, [...(byGlyph.get(glyph) ?? []), kind]);
    }
    const shared = [...byGlyph.entries()].filter(([, kinds]) => kinds.length > 1);
    expect(shared).toEqual([]);

    // The same glyph may not be missing from the set the component can actually draw.
    for (const glyph of byGlyph.keys()) {
      expect(ICON_NAMES).toContain(glyph);
    }
  });

  it("gives every family a heading glyph", () => {
    for (const family of NODE_FAMILIES) {
      expect(ICON_NAMES).toContain(FAMILY_ICON[family]);
    }
  });

  it("covers the contract exactly once across the eight families", () => {
    const grouped = NODE_FAMILIES.flatMap((family) => [...FAMILY_MEMBERS[family]]);
    expect(grouped).toHaveLength(NODE_KINDS.length);
    expect([...grouped].sort()).toEqual([...NODE_KINDS].sort());
  });
});

describe("family hues", () => {
  const tokens = readFileSync(join(REPO_ROOT, "frontend", "ui", "src", "tokens.css"), "utf8");

  /** The supported dark declaration block; drawing palette additions are separate. */
  function blocks(): { readonly name: string; readonly body: string }[] {
    const found: { name: string; body: string }[] = [];
    const pattern = /(:root,\s*\[data-theme="dark"\]|\[data-theme="light"\])\s*\{/g;
    let match = pattern.exec(tokens);
    while (match !== null) {
      const body = tokens.slice(match.index + match[0].length);
      const end = body.indexOf("\n}");
      found.push({ name: match[1] ?? "", body: body.slice(0, end) });
      match = pattern.exec(tokens);
    }
    return found;
  }

  const themeBlocks = blocks();

  it("declares the supported dark theme and removes the obsolete light theme", () => {
    expect(themeBlocks.length).toBeGreaterThanOrEqual(1);
    expect(themeBlocks[0]?.body).toContain("color-scheme: dark");
    expect(tokens).not.toContain('[data-theme="light"]');
  });

  it("declares a hue and a soft hue for every family in the supported theme", () => {
    expect(themeBlocks[0]).toBeDefined();
    for (const family of NODE_FAMILIES) {
      for (const block of themeBlocks.slice(0, 1)) {
        expect(block.body, `${FAMILY_COLOR_VAR[family]} in ${block.name}`).toContain(
          `${FAMILY_COLOR_VAR[family]}: oklch(`,
        );
        expect(block.body, `${FAMILY_SOFT_VAR[family]} in ${block.name}`).toContain(
          `${FAMILY_SOFT_VAR[family]}: oklch(`,
        );
      }
    }
  });

  it("separates the eight hues by at least 25 degrees, or by being near-neutral", () => {
    const dark = themeBlocks[0]?.body ?? "";
    const hues = NODE_FAMILIES.map((family) => {
      const match = new RegExp(`${FAMILY_COLOR_VAR[family]}: oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)`).exec(dark);
      expect(match, `${family} hue`).not.toBeNull();
      return { family, chroma: Number(match?.[2]), hue: Number(match?.[3]) };
    });

    for (const left of hues) {
      for (const right of hues) {
        if (left.family >= right.family) {
          continue;
        }
        const separation = Math.min(
          Math.abs(left.hue - right.hue),
          360 - Math.abs(left.hue - right.hue),
        );
        // Two hues closer than 25 degrees are only acceptable if one of them is close to neutral, which
        // is what `containers` is: a boundary is drawn as a surface, not as a signal.
        const neutral = left.chroma < 0.06 || right.chroma < 0.06;
        expect(
          separation >= 25 || neutral,
          `${left.family} (${String(left.hue)}) vs ${right.family} (${String(right.hue)}): ${String(separation)} degrees`,
        ).toBe(true);
      }
    }
  });

  it("labels every family in words, so hue is never the only cue", () => {
    for (const family of NODE_FAMILIES) {
      expect(FAMILY_LABELS[family].length).toBeGreaterThan(2);
    }
  });
});

describe("one icon library", () => {
  /**
   * Components allowed to contain an `<svg>` of their own, each because it draws data rather than a
   * picture. Anything else must go through `Icon`.
   */
  const DATA_DRAWINGS: Record<string, string> = {
    "frontend/src/components/Bar.tsx": "the product mark, drawn from the icon set's own stroke rules",
    "frontend/src/components/AppearanceMenu.tsx": "each palette's postcard: a two-wire scene drawn in that palette's inks",
    "frontend/src/atlas/StressTest.tsx": "the front door's map of a reference system, heated by the utilisation the engine reported",
    "frontend/src/components/Canvas.tsx": "the arrowhead marker definition",
    "frontend/src/sim/FlowReplay.tsx": "the actual wire polyline and engine-reported packet position",
    "frontend/src/sim/ComponentInterior.tsx": "the reported-bucket sparkline",
    "frontend/src/sim/StationDrilldown.tsx": "the drill-down's reported latency shape",
  };

  function sourceFiles(dir: string): string[] {
    const found: string[] = [];
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        found.push(...sourceFiles(path));
      } else if (/\.tsx$/.test(entry) && !entry.endsWith(".test.tsx")) {
        found.push(path);
      }
    }
    return found;
  }

  it("draws every picture through the one icon set", () => {
    const offenders: string[] = [];
    for (const dir of [join(REPO_ROOT, "frontend", "src"), join(REPO_ROOT, "frontend", "ui", "src")]) {
      for (const path of sourceFiles(dir)) {
        const key = relative(REPO_ROOT, path).split("\\").join("/");
        if (key === "frontend/ui/src/icons.tsx" || key in DATA_DRAWINGS) {
          continue;
        }
        const text = readFileSync(path, "utf8");
        if (/<svg\b/.test(text)) {
          offenders.push(key);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("imports no second icon package", () => {
    const banned = ["lucide-react", "react-icons", "@heroicons", "@radix-ui/react-icons", "feather-icons", "bootstrap-icons"];
    for (const dir of [join(REPO_ROOT, "frontend"), join(REPO_ROOT, "frontend", "ui")]) {
      const manifest = readFileSync(join(dir, "package.json"), "utf8");
      for (const name of banned) {
        expect(manifest, `${relative(REPO_ROOT, dir)} depends on ${name}`).not.toContain(name);
      }
    }
  });
});
