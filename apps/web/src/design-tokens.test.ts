import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Acceptance criterion 6: no raw colour literal exists outside the token file.
 *
 * A colour that is written where it is used cannot be themed, cannot be audited for contrast, and drifts
 * from the rest of the surface. This test fails the build when one appears.
 */

// Vitest runs with the package as its working directory, which is the only anchor that holds.
const REPO_ROOT = resolve(process.cwd(), "..", "..");

/** Directories that may hold surface code. */
const SCANNED_DIRS = [join(REPO_ROOT, "apps", "web", "src"), join(REPO_ROOT, "packages", "ui", "src")];

/** The only file allowed to declare a colour. */
const TOKEN_FILE = join(REPO_ROOT, "packages", "ui", "src", "tokens.css");

const FORBIDDEN: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: "hex colour", pattern: /#[0-9a-fA-F]{3,8}\b/ },
  { name: "rgb() or rgba()", pattern: /\brgba?\(/ },
  { name: "hsl() or hsla()", pattern: /\bhsla?\(/ },
  { name: "oklch()", pattern: /\boklch\(/ },
  { name: "named colour", pattern: /:\s*(?:white|black)\b/ },
  { name: "transition: all", pattern: /transition:\s*all\b/ },
];

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      found.push(...sourceFiles(path));
    } else if (/\.(?:ts|tsx|css)$/.test(entry) && !entry.endsWith(".test.ts") && !entry.endsWith(".test.tsx")) {
      found.push(path);
    }
  }
  return found;
}

describe("design tokens", () => {
  const files = SCANNED_DIRS.flatMap(sourceFiles).filter((path) => path !== TOKEN_FILE);

  it("scans the surface code at all", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it("declares every colour in the token file and nowhere else", () => {
    const offenders: string[] = [];
    for (const path of files) {
      const text = readFileSync(path, "utf8");
      text.split("\n").forEach((line, index) => {
        for (const rule of FORBIDDEN) {
          if (rule.pattern.test(line)) {
            offenders.push(`${relative(REPO_ROOT, path)}:${String(index + 1)} ${rule.name}: ${line.trim()}`);
          }
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it("keeps the token file itself the one place a colour is written", () => {
    const tokens = readFileSync(TOKEN_FILE, "utf8");
    expect(tokens).toMatch(/--color-canvas:/);
    expect(tokens).toMatch(/--radius-lg:/);
    expect(tokens).toMatch(/--ease-standard: cubic-bezier\(0\.2, 0, 0, 1\)/);
    expect(tokens).toMatch(/--press-scale: 0\.96/);
  });
});
