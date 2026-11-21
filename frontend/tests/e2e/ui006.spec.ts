import { loadWebServiceExample } from "./helpers/templates";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Download, type Page } from "@playwright/test";
import { waitForCanvasToSettle } from "./helpers/settle";

/**
 * UI-006's journeys.
 *
 * Every claim this task makes is checked here against a real browser rather than described in a document:
 * the four exports are produced, read back from disk and opened; the JSON is submitted to the authorititative
 * validator; the share link is opened in a fresh browser profile and compared document for document; and the
 * presentation walk is checked for the defect its first version had, where the panel covered the component it
 * was presenting.
 */

const EVIDENCE = join(process.cwd(), "test-results", "ui-006-current");
const DOWNLOADS = join(EVIDENCE, "downloads");

test.beforeAll(() => {
  mkdirSync(DOWNLOADS, { recursive: true });
});

/** Loads the worked example through the validator, as a person does. */
async function loadExample(page: Page): Promise<void> {
  await loadWebServiceExample(page);
  await page.getByTestId("view-simulate").click();
  await page.getByTestId("lens-trace").click();
  await expect(page.getByTestId("sim-overlay")).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(async () => await page.locator(".graph-node").count(), { timeout: 30_000 })
    .toBe(8);
  // UI-008 moved interiors into the selection overlay; the engine badge proves the run is ready.
  await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 60_000 });
}

/**
 * Opens the command palette, which is where UI-006's chrome went.
 *
 * UI-005 removed the header cluster — Export's dropdown, Share and the present toggle — and made the palette
 * the home of every command. The behaviours are UI-006's; only the entry points moved, so the journeys below
 * drive the palette command where they used to drive the control.
 */
async function openPalette(page: Page): Promise<void> {
  await page.getByTestId("open-palette").click();
  await expect(page.getByTestId("command-palette")).toBeVisible();
}

/** Runs one palette command; like the old menu items, clicking it closes the surface it ran from. */
async function runCommand(page: Page, id: string): Promise<void> {
  await openPalette(page);
  await page.getByTestId(`command-${id}`).click();
  await expect(page.getByTestId("command-palette")).toHaveCount(0);
}

/**
 * Produces one export through the palette and hands back the saved file.
 *
 * The export *dropdown* is one of the surfaces that genuinely no longer exists — the palette carries the
 * four formats as `command-export-<format>` — so the file is produced by running the command.
 */
async function exportAs(page: Page, format: string): Promise<Download> {
  await openPalette(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId(`command-export-${format}`).click(),
  ]);
  const path = join(DOWNLOADS, download.suggestedFilename());
  await download.saveAs(path);
  return download;
}

/** Builds a file URL-safe base64 payload, the same shape the share link carries. */
function base64Url(text: string): string {
  return Buffer.from(text, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

test.describe("the first-run state", () => {
  test("says what this is, offers the way in, and disables what cannot work yet", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("stress-headline")).toBeVisible();
    await page.getByRole("button", { name: "Components", exact: true }).click();
    await expect(page.getByTestId("component-library")).toBeVisible();
    await page.getByRole("button", { name: "Components", exact: true }).click();
    await expect(page.getByTestId("component-library")).toBeHidden();
    await expect(page.getByTestId("load-example")).toBeVisible();

    // A run prompt over an empty document would be an affordance that cannot work.
    await expect(page.getByTestId("sim-overlay")).toBeHidden();

    // The drawing exports are disabled, and the reason is on the control rather than in a console.
    //
    // UI-006 stated this on the dropdown's disabled item and its `title`. The dropdown is gone (UI-005 made
    // the palette the one command surface), so the assertion moved to the closest surviving surface: the
    // palette command's own disabled state and its hint, which is now where the reason is rendered.
    // Simulate is not offered until there is a system to run.
    await expect(page.getByTestId("view-simulate")).toHaveCount(0);
    await openPalette(page);
    await expect(page.getByTestId("command-export-png")).toBeDisabled();
    await expect(page.getByTestId("command-export-svg")).toBeDisabled();
    await expect(page.getByTestId("command-export-png")).toContainText("Nothing to draw yet: the document declares no components");
    // The document exports are not: there is a document, it simply has nothing in it.
    await expect(page.getByTestId("command-export-json")).toBeEnabled();
    await expect(page.getByTestId("command-export-mermaid")).toBeEnabled();

    // Presenting an empty document states that there is no walk to take. The header's present toggle is gone;
    // the palette command starts the same walk, and the empty card is unchanged.
    await page.getByTestId("command-present").click();
    await expect(page.getByText("Nothing to present")).toBeVisible();
    await expect(page.getByText("This document declares no components, so there is no walk to take.")).toBeVisible();
    await page.getByRole("button", { name: "Leave presentation" }).click();
    await expect(page.getByText("Nothing to present")).toBeHidden();
  });

  test("walks every state of the export command, including the ones a pointer cannot reach", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);

    // UI-006's export dropdown and its hover/focus/keyboard states are gone: UI-005 made the command palette
    // the one command surface. Every state the menu carried — closed, open, hovered, focused — is read from
    // the palette command that replaced the menu item, which is the closest surviving surface. The palette's
    // own search field is focused on open, so a keyboard user is inside it without reaching for a pointer.
    await expect(page.getByTestId("command-palette")).toHaveCount(0);
    await openPalette(page);
    await expect(page.getByTestId("palette-filter")).toBeFocused();

    const item = page.getByTestId("command-export-png");
    await item.scrollIntoViewIfNeeded();
    await item.hover();
    const hovered = await item.evaluate((element) => getComputedStyle(element).backgroundColor);
    await page.mouse.move(0, 0);
    const resting = await item.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(hovered).not.toBe(resting);

    // Focus-visible: a ring, from the shared focus token, not a colour change only. Tabbing from the search
    // field reaches a command by keyboard, and the ring the shared token gives it is measurable there.
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const active = document.activeElement;
      return active instanceof HTMLElement
        ? { id: active.getAttribute("data-testid"), outline: getComputedStyle(active).outlineStyle }
        : null;
    });
    expect(focused?.id).toMatch(/^command-/);
    expect(focused?.outline).not.toBe("none");

    // Escape closes it, as it closed the menu.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("command-palette")).toHaveCount(0);

    // The share button's own "Copied" label is gone with the header. The copied state is still reported in
    // words — on the palette command's label and in the toast — so the toast is not the only cue.
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await runCommand(page, "share");
    await expect(page.getByText("Share link copied")).toBeVisible();
    await openPalette(page);
    await expect(page.getByTestId("command-share")).toContainText("Share link copied");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("command-palette")).toHaveCount(0);

    // Present is a toggle. Its `aria-pressed` button is gone; the palette command states the mode in words,
    // and the presentation card itself is the pressed state. Escape still leaves, as it did.
    const present = page.getByTestId("command-present");
    await openPalette(page);
    await expect(present).toContainText("Present the components");
    await present.click();
    await expect(page.locator(".present")).toBeVisible();
    await expect(page.getByTestId("walk-total")).toHaveText("Walk: 8 components");
    await openPalette(page);
    await expect(present).toContainText("Exit component presentation");
    // The palette's own field holds focus, so Escape closes the palette rather than leaving the walk; the
    // next Escape, with the palette gone, is the one that leaves — exactly as the header toggle behaved.
    await expect(page.getByTestId("palette-filter")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("command-palette")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator(".present")).toHaveCount(0);
    await openPalette(page);
    await expect(present).toContainText("Present the components");
    await page.keyboard.press("Escape");
  });
});

test.describe("the canvas at 1440x900", () => {
  test("clips no label and draws nothing outside a card", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);

    const defects = await page.evaluate(() => {
      const scale = Number(/scale\(([\d.]+)\)/.exec(document.querySelector(".react-flow__viewport")?.getAttribute("style") ?? "")?.[1] ?? 1);
      const clipped: string[] = [];
      for (const element of document.querySelectorAll<HTMLElement>("body *")) {
        const style = getComputedStyle(element);
        if (style.display === "none" || style.visibility === "hidden") continue;
        // `ui-visually-hidden` is clipped on purpose, and a connection handle is a dot on a border.
        if (element.classList.contains("ui-visually-hidden")) continue;
        if (element.classList.contains("react-flow__handle")) continue;
        if (element.children.length > 0) continue;
        // Only text is measured: a divider or an empty box has no label to clip.
        if ((element.textContent ?? "").trim() === "") continue;
        if (element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1) {
          clipped.push(`${element.className || element.tagName}: ${(element.textContent ?? "").slice(0, 40)}`);
        }
      }

      const outside: string[] = [];
      for (const card of document.querySelectorAll<HTMLElement>(".graph-node")) {
        const box = card.getBoundingClientRect();
        for (const child of card.querySelectorAll<HTMLElement>("*")) {
          if (child.classList.contains("react-flow__handle")) continue;
          const bounds = child.getBoundingClientRect();
          if (bounds.width === 0 || bounds.height === 0) continue;
          if (bounds.right > box.right + 1 || bounds.bottom > box.bottom + 1.5) {
            outside.push(`${card.querySelector(".graph-node__label")?.textContent} → ${child.className}`);
          }
        }
        if (card.scrollHeight > card.clientHeight + 1) {
          outside.push(`${card.querySelector(".graph-node__label")?.textContent} → card content taller than the card`);
        }
      }
      return { scale, clipped, outside };
    });

    expect(defects.clipped).toEqual([]);
    expect(defects.outside).toEqual([]);
    expect(defects.scale).toBeGreaterThan(0.5);
  });

  test("checks current visible first-run and simulation text against AA in dark mode", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Measured, not eyeballed, and measured through the browser's own colour conversion so a token authored
    // in oklch is resolved the way the screen resolves it. 0.63 and 0.58 as `--color-text-faint` failed this
    // at 4.91:1 and 4.28:1; the tokens are 0.68 and 0.5 now.
    const audit = async (): Promise<{ name: string; ratio: number; size: string }[]> => {
      return await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const context = canvas.getContext("2d");
        if (context === null) throw new Error("Contrast audit requires a 2D canvas context");
        const resolve = (value: string): { r: number; g: number; b: number; a: number } => {
          context.clearRect(0, 0, 1, 1);
          context.fillStyle = "#000000";
          context.fillStyle = value;
          context.fillRect(0, 0, 1, 1);
          const [r = 0, g = 0, b = 0, a = 255] = context.getImageData(0, 0, 1, 1).data;
          return { r, g, b, a: a / 255 };
        };
        const luminance = ({ r, g, b }: { r: number; g: number; b: number }): number => {
          const channel = (value: number): number => {
            const x = value / 255;
            return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
          };
          return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
        };
        const backgroundOf = (element: Element): { r: number; g: number; b: number; a: number } => {
          let node: Element | null = element;
          while (node !== null) {
            const colour = resolve(getComputedStyle(node).backgroundColor);
            if (colour.a === 1) return colour;
            node = node.parentElement;
          }
          return { r: 255, g: 255, b: 255, a: 1 };
        };
        const rows: { name: string; ratio: number; size: string }[] = [];
        for (const [selector, name] of [
          [".graph-node__label", "card label"],
          [".graph-node__family", "card family caption"],
          [".graph-node__kind", "card kind caption"],
          [".interior__figure dt", "interior figure label"],
          [".interior__figure dd", "interior figure value"],
          [".interior__missing", "not-modelled line"],
          [".component-library__item", "library item"],
          [".component-library__group h3", "library group"],
          [".bar__title", "document title"],
          [".bar__view-switch button", "view switch"],
          [".statusbar__figure", "status figure"],
          // The first-run state is audited on its own pass below, before a document exists.
          [".sheet__headline", "empty title"],
          [".sheet__lede", "empty body"],
          ['.atlas__actions .start-choice:first-child strong', "add components action"],

          ['[data-testid="load-example"]', "starter browse action"],
        ] as [string, string][]) {
          const element = document.querySelector(selector);
          if (element === null || element.getBoundingClientRect().width === 0 || element.getBoundingClientRect().height === 0) continue;
          const style = getComputedStyle(element);
          const background = backgroundOf(element);
          const raw = resolve(style.color);
          const foreground = {
            r: raw.r * raw.a + background.r * (1 - raw.a),
            g: raw.g * raw.a + background.g * (1 - raw.a),
            b: raw.b * raw.a + background.b * (1 - raw.a),
          };
          const a = luminance(foreground);
          const b = luminance(background);
          const [hi, lo] = a > b ? [a, b] : [b, a];
          rows.push({ name, ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100, size: style.fontSize });
        }
        return rows;
      });
    };

    await page.goto("/");
    const readings: Record<string, { name: string; ratio: number; size: string }[]> = {};
    for (const theme of ["dark"]) {
      await page.evaluate((value) => localStorage.setItem("azmuth-hld.theme", value), theme);
      // The empty state first, because it is what a visitor sees before there is a document to audit.
      await page.reload();
      await expect(page.getByTestId("stress-headline")).toBeVisible();
      const empty = await audit();
      for (const required of ["empty title", "empty body", "add components action", "starter browse action"]) {
        expect(empty.some((row) => row.name === required), `contrast reading for ${required}`).toBe(true);
      }
      await loadExample(page);
      await page.locator(".react-flow__node", { hasText: "Primary database" }).click();
      readings[theme] = [...empty, ...(await audit())];
    }
    console.log(`UI-006 contrast :: ${JSON.stringify(readings)}`);

    // The empty page has no view switch (there is nothing to simulate yet), so it gives one reading fewer.
    expect(readings.dark?.length).toBeGreaterThanOrEqual(8);
    for (const theme of ["dark"]) {
      for (const row of readings[theme] ?? []) {
        // AA for text below 18.66px, which is all of it here.
        expect(row.ratio, `${theme} — ${row.name} at ${row.size}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test("keeps every metric in tabular figures", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);
    await page.locator(".react-flow__node", { hasText: "Primary database" }).click();
    await page.getByTestId("selection-present").click();
    const figures = await page.locator(".interior__figure dd").all();
    expect(figures.length).toBeGreaterThanOrEqual(4);
    for (const figure of figures) {
      await expect(figure).toHaveCSS("font-variant-numeric", "tabular-nums");
    }
  });
});

test.describe("the four exports", () => {
  test("produces JSON with no layout in it, and the validator accepts it", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);
    const download = await exportAs(page, "json");
    expect(download.suggestedFilename()).toBe("graph-web-service-example-rev-0001.json");

    const text = readFileSync(join(DOWNLOADS, download.suggestedFilename()), "utf8");
    const parsed = JSON.parse(text) as {
      graph_id: string;
      nodes: unknown[];
      edges: unknown[];
      provenance: Record<string, unknown>;
    };
    expect(parsed.graph_id).toBe("graph-web-service-example");
    expect(parsed.nodes).toHaveLength(8);
    expect(parsed.edges).toHaveLength(10);

    // No view state, at any depth.
    expect(text).not.toContain('"position"');
    expect(text).not.toContain('"layout"');
    expect(text).not.toMatch(/"x":\s*-?\d/);
    expect(text).not.toMatch(/"y":\s*-?\d/);
    expect(text).not.toContain('"selected"');

    // The authoritative validator, not the JSON Schema: this is the round trip the packet asks for.
    const verdict = await page.request.post("/api/graphs/validate", {
      data: parsed,
      headers: { "content-type": "application/json" },
    });
    expect(verdict.status()).toBe(200);
    const report = (await verdict.json()) as { outcome: string; errors: unknown[] };
    expect(report.outcome).toBe("valid");
    expect(report.errors).toEqual([]);
  });

  test("produces SVG that parses as XML and renders in the browser", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);
    const download = await exportAs(page, "svg");
    expect(download.suggestedFilename()).toBe("graph-web-service-example-rev-0001.svg");
    const text = readFileSync(join(DOWNLOADS, download.suggestedFilename()), "utf8");

    const opened = await page.evaluate(async (svg) => {
      const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
      const failure = parsed.querySelector("parsererror")?.textContent ?? null;
      const declared = {
        width: Number(parsed.documentElement.getAttribute("width")),
        height: Number(parsed.documentElement.getAttribute("height")),
      };
      // Opened as an image, which is what a viewer does: it must decode at the size it declares.
      const decoded = await new Promise<{ ok: boolean; width: number; height: number }>((resolve) => {
        const image = new Image();
        image.onload = () => resolve({ ok: true, width: image.naturalWidth, height: image.naturalHeight });
        image.onerror = () => resolve({ ok: false, width: 0, height: 0 });
        image.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
      });
      return { failure, declared, decoded, cards: parsed.querySelectorAll("rect").length };
    }, text);

    expect(opened.failure).toBeNull();
    expect(opened.decoded.ok).toBe(true);
    expect(opened.decoded.width).toBe(opened.declared.width);
    expect(opened.decoded.height).toBe(opened.declared.height);
    expect(opened.cards).toBeGreaterThan(8);
    // The picture carries the component names, so it is readable without the application.
    // A long name wraps onto a second line, as the card on the canvas does.
    expect(text).toMatch(/>Edge load(?: balancer|<\/text>[\s\S]*?>balancer)</);
    expect(text).toContain("No run: a run is not part of a document.");
  });

  test("produces a PNG whose header matches the size the surface reported", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);
    const download = await exportAs(page, "png");
    expect(download.suggestedFilename()).toBe("graph-web-service-example-rev-0001.png");

    const bytes = readFileSync(join(DOWNLOADS, download.suggestedFilename()));
    // Magic number, then IHDR: width and height are big-endian 32-bit at offsets 16 and 20.
    expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(bytes.subarray(12, 16).toString("ascii")).toBe("IHDR");
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    expect(width).toBeGreaterThan(1000);
    expect(height).toBeGreaterThan(500);
    // 2x, which is what the surface states in its own toast.
    expect(width % 2).toBe(0);

    // And it decodes, which is the only honest way to call a PNG a PNG.
    const decoded = await page.evaluate(async (base64) => {
      return await new Promise<{ ok: boolean; width: number; height: number }>((resolve) => {
        const image = new Image();
        image.onload = () => resolve({ ok: true, width: image.naturalWidth, height: image.naturalHeight });
        image.onerror = () => resolve({ ok: false, width: 0, height: 0 });
        image.src = `data:image/png;base64,${base64}`;
      });
    }, bytes.toString("base64"));
    expect(decoded.ok).toBe(true);
    expect(decoded.width).toBe(width);
    expect(decoded.height).toBe(height);
  });

  test("produces Mermaid holding every component and every relationship", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);
    const download = await exportAs(page, "mermaid");
    expect(download.suggestedFilename()).toBe("graph-web-service-example-rev-0001.mmd");
    const text = readFileSync(join(DOWNLOADS, download.suggestedFilename()), "utf8");

    expect(text.split("\n")[0]).toBe("%% graph-web-service-example @ rev-0001");
    expect(text).toContain("flowchart LR");
    // One subgraph per family the example uses, and one node line per component.
    expect(text.match(/^\s{2}subgraph /gm) ?? []).toHaveLength(5);
    expect(text.match(/^\s{4}[A-Za-z0-9_]+\["/gm) ?? []).toHaveLength(8);
    expect(text.match(/-->/g) ?? []).toHaveLength(10);
    // Every label, and every relationship, spelled out.
    for (const label of ["Edge CDN", "Edge load balancer", "Application tier", "Session cache", "Primary database", "Read replica", "Job queue", "Background worker"]) {
      expect(text).toContain(label);
    }
    for (const relationship of ["reads from", "writes to", "publishes to", "consumes from", "routes to", "calls"]) {
      expect(text).toContain(`|${relationship}|`);
    }
    // Identifiers stay inside the diagram language's alphabet.
    for (const identifier of text.match(/^\s*[A-Za-z0-9_]+/gm) ?? []) {
      expect(identifier.trim()).toMatch(/^[A-Za-z0-9_]+$/);
    }
  });
});

test.describe("the share link", () => {
  test("carries the document in the fragment, and a fresh profile loads the same one", async ({ page, browser }) => {
    await page.goto("/");
    await loadExample(page);
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);

    // Nothing in the fragment may be sent to a server, so every request is watched while the link is made
    // and opened.
    const requested: string[] = [];
    page.on("request", (request) => requested.push(request.url()));

    // The share button's own "Copied" label went with the header; the copied state is reported in words by
    // the toast, which is where UI-005 put it. The link in the clipboard is what the test is really about.
    await runCommand(page, "share");
    await expect(page.getByText("Share link copied")).toBeVisible();
    const url = await page.evaluate(async () => await navigator.clipboard.readText());
    expect(url).toContain("#d=");
    const value = url.slice(url.indexOf("#d=") + 3);
    // A fragment is base64url: no separator that could turn it into a path, a query or a second fragment.
    expect(/^[0-9A-Za-z_.-]+$/.test(value)).toBe(true);
    expect(value.startsWith("1.")).toBe(true);

    // A fresh profile: a new context has no storage, no theme and no document.
    const fresh = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const freshPage = await fresh.newPage();
    const freshRequests: string[] = [];
    freshPage.on("request", (request) => freshRequests.push(request.url()));
    await freshPage.goto(url);
    await expect(freshPage.getByText("Shared document loaded")).toBeVisible({ timeout: 30_000 });
    await expect(freshPage.locator(".graph-node")).toHaveCount(8);
    await expect(freshPage.locator(".graph-node__label", { hasText: "Primary database" })).toBeVisible();
    await freshPage.locator("summary.bar__menu-trigger").click();
    await expect(freshPage.getByText("Checked by the validator")).toBeVisible();
    // The same document, compared by what it declares rather than by the order a renderer happened to
    // paint it in: the identifier, the counts, and every component name.
    await expect(freshPage.locator(".statusbar__figure", { hasText: "8 components" })).toBeVisible();
    await expect(freshPage.locator(".statusbar__figure", { hasText: "10 relationships" })).toBeVisible();
    // Verify the identifier through the visible Diagnostics surface, rather than hidden chrome.
    await freshPage.getByRole("button", { name: "Diagnostics", exact: true }).click();
    const diagnostics = freshPage.getByRole("dialog", { name: "Diagnostics" });
    await expect(diagnostics.getByText("graph-web-service-example", { exact: true })).toBeVisible();
    const sharedDocument = JSON.parse(await diagnostics.locator("pre").innerText());
    expect(sharedDocument.graph_id).toBe("graph-web-service-example");
    expect(sharedDocument.nodes).toHaveLength(8);
    expect(sharedDocument.edges).toHaveLength(10);
    await freshPage.keyboard.press("Escape");
    const labels = await freshPage.locator(".graph-node__label").allTextContents();
    const expected = [
      "Edge CDN",
      "Edge load balancer",
      "Application tier",
      "Session cache",
      "Primary database",
      "Read replica",
      "Job queue",
      "Background worker",
    ];
    expect([...labels].sort()).toEqual([...expected].sort());
    // Document order, which is the order the document declares, not the order the tiers draw in.
    expect(labels).toEqual(expected);
    // And the relationships came through too.
    await expect(freshPage.locator(".react-flow__edge")).toHaveCount(10);
    await fresh.close();

    // No request carried the payload, in either profile.
    for (const request of [...requested, ...freshRequests]) {
      expect(request).not.toContain("#d=");
      expect(request).not.toContain(value);
    }
  });

  test("names a damaged link rather than loading nothing quietly", async ({ page }) => {
    await page.goto(`/#d=1.notbase64atall!!`);
    await expect(page.getByText("This share link could not be read")).toBeVisible();
    await expect(page.getByText(/damaged|not JSON|payload/)).toBeVisible();
    // And leaves the surface usable.
    await loadExample(page);
  });

  test("refuses a link whose payload is not a document", async ({ page }) => {
    await page.goto(`/#d=0.${base64Url(JSON.stringify({ hello: "world" }))}`);
    await expect(page.getByText("This share link could not be read")).toBeVisible();
    await expect(page.getByText(/not a System Graph document/)).toBeVisible();
  });
});

test.describe("component presentation", () => {
  test("walks every component without covering the one it is presenting", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);
    // UI-006's header present toggle is gone; the palette command starts the same walk, at the first
    // component, and the walk's own total is the state the surface now exposes.
    await runCommand(page, "present");
    await expect(page.locator(".present")).toBeVisible();
    await expect(page.getByTestId("walk-total")).toHaveText("Walk: 8 components");

    const seen: string[] = [];
    for (let index = 0; index < 8; index += 1) {
      // The spotlight is applied in a passive effect, so the assertion waits for it rather than racing it.
      await expect(page.locator('.react-flow__node[data-spotlight="dimmed"]')).toHaveCount(7);
      // Spotlight state precedes the animated camera. Measure once the card clears its panel.
      await expect.poll(() => page.evaluate(() => {
        const panel = document.querySelector(".present")?.getBoundingClientRect();
        const active = document.querySelector('.react-flow__node[data-spotlight="active"]')?.getBoundingClientRect();
        return panel !== undefined && active !== undefined &&
          (active.right < panel.left || active.left > panel.right || active.bottom < panel.top || active.top > panel.bottom);
      })).toBe(true);
      const step = await page.evaluate(() => {
        const panel = document.querySelector(".present")?.getBoundingClientRect();
        const active = document.querySelector('.react-flow__node[data-spotlight="active"]')?.getBoundingClientRect();
        const dimmed = document.querySelectorAll('.react-flow__node[data-spotlight="dimmed"]').length;
        const overlap =
          panel !== undefined && active !== undefined &&
          !(active.right < panel.left || active.left > panel.right || active.bottom < panel.top || active.top > panel.bottom);
        return {
          title: document.querySelector(".present__title")?.textContent ?? null,
          ordinal: document.querySelector(".present__ordinal")?.textContent ?? null,
          dimmed,
          overlap,
        };
      });
      expect(step.title, `step ${String(index + 1)}`).not.toBeNull();
      expect(step.ordinal).toBe(`${String(index + 1)} of 8`);
      // The rest of the graph is dimmed, and the presented card is not covered by the card that presents it.
      expect(step.dimmed).toBe(7);
      expect(step.overlap, `step ${String(index + 1)} — ${String(step.title)}`).toBe(false);
      seen.push(step.title ?? "");
      await page.getByTestId("present-next").click();
      // The pan settles before the next measurement.
      await waitForCanvasToSettle(page);
    }

    // Every component walked exactly once, and the walk wraps to the first.
    expect(new Set(seen).size).toBe(8);
    expect(seen[0]).toBe("Edge CDN");

    // The card states the component's declared configuration and its relationships honestly. `Edge CDN`
    // declares none, which is why the card says so rather than leaving the region blank; the application
    // tier declares three replicas.
    await expect(page.locator(".present__title")).toHaveText("Edge CDN");
    await expect(page.getByText("The document declares no configuration for this component.")).toBeVisible();
    await page.getByTestId("present-jump").selectOption("2");
    await expect(page.locator(".present__title")).toHaveText("Application tier");
    await expect(page.locator(".present__figure", { hasText: "replicas" })).toContainText("3");
    await expect(page.locator(".present__figure", { hasText: "reported" })).toHaveCount(0);
    await expect(page.locator(".present__links li", { hasText: "reads from" }).first()).toContainText("Session cache");
    // The figures beside the card are the run's, marked as such.
    await expect(page.getByText("from the run")).toBeVisible();

    // Escape leaves, the dimming is removed, and the viewport is restored. The `aria-pressed` toggle that
    // used to report this is gone; the presentation card's own absence is the surviving state.
    await page.keyboard.press("Escape");
    await expect(page.locator(".present")).toHaveCount(0);
    await expect(page.locator('.react-flow__node[data-spotlight="dimmed"]')).toHaveCount(0);
    await expect(page.locator(".canvas-host")).not.toHaveAttribute("data-presentation", "on");
  });

  test("presents the selected component from the selection overlay", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);
    // UI-006's present control was in the header; UI-005 put the selected component's own actions on the
    // selection overlay, so "present this one" lives there now.
    await page.locator(".graph-node", { hasText: "Primary database" }).click();
    await expect(page.getByTestId("selection-overlay")).toBeVisible();
    await page.getByTestId("selection-present").click();
    await expect(page.locator(".present__title")).toHaveText("Primary database");
    // While presentation is on, the selection overlay is not rendered.
    await expect(page.getByTestId("selection-overlay")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator(".present")).toHaveCount(0);
  });

  test("stops the playhead moving while a walk is in progress", async ({ page }) => {
    await page.goto("/");
    await loadExample(page);
    const before = await page.getByTestId("transport-time").textContent();
    await runCommand(page, "present");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("present-jump")).toHaveValue("2");
    expect(await page.getByTestId("transport-time").textContent()).toBe(before);
    await page.keyboard.press("Escape");
  });
});
