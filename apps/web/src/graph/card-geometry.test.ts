import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { NODE_HEIGHT, NODE_WIDTH } from "./layout";

/**
 * The craft gates UI-006 adds, each measuring a claim that prose cannot.
 *
 * 1. **The card the router measures is the card the browser draws.** `NODE_WIDTH` and `NODE_HEIGHT` are the
 *    geometry the orthogonal router routes around and the no-crossing test asserts against; `--node-width`
 *    and `--node-height` are what the browser actually paints. When they drift, edges cross cards and a card
 *    whose content outgrew its declared height paints outside itself. This is the gate for the defect that
 *    found UI-006's card-caption overflow.
 * 2. **Type comes from the scale.** No `font-size`, `line-height` or `letter-spacing` pixel literal exists in
 *    the surface CSS. The surface used 9px and 10px literals; 10px is now `--text-2xs`, and nothing below
 *    that is allowed to appear again.
 * 3. **Spacing comes from the scale.** No `gap`, `padding` or `margin` pixel literal either. Component
 *    *geometry* — a 20px glyph chip, a 5px gauge bar, a 9px connection handle — is not a spacing rhythm and
 *    stays a literal on purpose; it is a size, not a step.
 */

const REPO_ROOT = resolve(process.cwd(), "..", "..");
const TOKENS = join(REPO_ROOT, "packages", "ui", "src", "tokens.css");
const CSS_FILES = [
  join(REPO_ROOT, "packages", "ui", "src", "primitives.css"),
  join(REPO_ROOT, "apps", "web", "src", "styles.css"),
];

/** Directories that may render a metric. */
const TSX_DIRS = [join(REPO_ROOT, "apps", "web", "src"), join(REPO_ROOT, "packages", "ui", "src")];

/** Every `.tsx` file under a directory. */
function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      found.push(...sourceFiles(path));
    } else if (entry.endsWith(".tsx") && !entry.endsWith(".test.tsx")) {
      found.push(path);
    }
  }
  return found;
}

/** The declaration block for a selector, or the empty string when the file does not declare it. */
function ruleFor(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\n)\\s*${escaped}\\s*\\{[^}]*\\}`).exec(css)?.[0] ?? "";
}

/** Keeps only declaration lines, so a comment explaining a value cannot be mistaken for the value. */
function declarationLines(css: string): { readonly line: number; readonly text: string }[] {
  const found: { line: number; text: string }[] = [];
  let inComment = false;
  css.split("\n").forEach((text, index) => {
    let line = text;
    if (inComment) {
      const end = line.indexOf("*/");
      if (end === -1) {
        return;
      }
      line = line.slice(end + 2);
      inComment = false;
    }
    const start = line.indexOf("/*");
    if (start !== -1) {
      const end = line.indexOf("*/", start);
      if (end === -1) {
        inComment = true;
        line = line.slice(0, start);
      } else {
        line = line.slice(0, start) + line.slice(end + 2);
      }
    }
    if (line.includes(":")) {
      found.push({ line: index + 1, text: line });
    }
  });
  return found;
}

describe("card geometry", () => {
  it("matches the tokens the browser paints with, so the router routes around the real card", () => {
    const tokens = readFileSync(TOKENS, "utf8");
    const width = /--node-width:\s*(\d+)px;/.exec(tokens)?.[1];
    const height = /--node-height:\s*(\d+)px;/.exec(tokens)?.[1];
    expect(width, "--node-width").toBeDefined();
    expect(height, "--node-height").toBeDefined();
    expect(NODE_WIDTH).toBe(Number(width));
    expect(NODE_HEIGHT).toBe(Number(height));
  });

  it("declares the card's size from those tokens rather than from literals", () => {
    const css = readFileSync(join(REPO_ROOT, "apps", "web", "src", "styles.css"), "utf8");
    const card = /\.graph-node\s*\{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(card).toContain("width: var(--node-width)");
    expect(card).toContain("height: var(--node-height)");
  });
});

describe("the type and spacing scales", () => {
  it("has no pixel literal in any font-size, line-height or letter-spacing declaration", () => {
    const offenders: string[] = [];
    for (const path of CSS_FILES) {
      for (const { line, text } of declarationLines(readFileSync(path, "utf8"))) {
        if (/\b(font-size|line-height|letter-spacing)\s*:\s*[^;]*\d+px/.test(text)) {
          offenders.push(`${relative(REPO_ROOT, path)}:${String(line)} ${text.trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("has no pixel literal in any gap, padding or margin declaration", () => {
    const offenders: string[] = [];
    for (const path of CSS_FILES) {
      for (const { line, text } of declarationLines(readFileSync(path, "utf8"))) {
        if (
          /(^|\s)(row-gap|column-gap|gap|padding|padding-inline|padding-inline-start|padding-inline-end|padding-block|margin|margin-top|margin-bottom|margin-inline|margin-inline-start|margin-inline-end)\s*:\s*[^;]*\d+px/.test(
            text,
          )
        ) {
          offenders.push(`${relative(REPO_ROOT, path)}:${String(line)} ${text.trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("uses a type step for every size, and the smallest step is not below 10px", () => {
    const tokens = readFileSync(TOKENS, "utf8");
    const steps = [...tokens.matchAll(/--text-(?:2xs|xs|sm|md|lg|xl|2xl):\s*(\d+)px;/g)].map((match) =>
      Number(match[1]),
    );
    expect(steps.length).toBeGreaterThanOrEqual(6);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(10);
    // Ascending, so a reader can rely on the order of the names.
    expect([...steps].sort((left, right) => left - right)).toEqual(steps);
  });

  it("keeps tabular figures on every element that carries a changing metric", () => {
    const css = readFileSync(join(REPO_ROOT, "apps", "web", "src", "styles.css"), "utf8");
    const primitives = readFileSync(join(REPO_ROOT, "packages", "ui", "src", "primitives.css"), "utf8");
    const tsx = TSX_DIRS.flatMap(sourceFiles);
    const jsx = tsx.map((path) => readFileSync(path, "utf8")).join("\n");

    for (const selector of [
      "statusbar__figure",
      "transport__time",
      "interior__figure dd",
      "interior__live",
      "present__figure dd",
      "present__ordinal",
      "tree__live",
    ]) {
      const rule = ruleFor(css, `.${selector}`);
      // Either the rule itself carries tabular figures, or the element does in the component that renders it.
      const className = selector.split(" ")[0] ?? selector;
      const inCss = rule.includes("tabular-nums");
      const inJsx = new RegExp(`${className}[^"\n]*ui-tabular|ui-tabular[^"\n]*${className}`).test(jsx);
      expect(inCss || inJsx, `${selector}: ${rule.trim()}`).toBe(true);
    }

    // And the utility itself is defined in the primitives, where every other shared rule lives.
    expect(primitives).toContain(".ui-tabular");
    expect(primitives).toMatch(/\.ui-tabular\s*\{[^}]*tabular-nums/);
  });

  it("does not stack a metric behind an ellipsis", () => {
    // A figure or identifier a reader cannot finish reading is not a figure. Nothing on this surface
    // ellipsises metrics; compact card names/config summaries have a full title and inspector.
    const css = readFileSync(join(REPO_ROOT, "apps", "web", "src", "styles.css"), "utf8");
    const offenders: string[] = [];
    const metricsCss = css.replace(ruleFor(css, ".graph-node__label"), "").replace(ruleFor(css, ".graph-node__detail"), "");
    for (const { line, text } of declarationLines(metricsCss)) {
      if (/text-overflow:\s*ellipsis/.test(text)) {
        offenders.push(`apps/web/src/styles.css:${String(line)} ${text.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
