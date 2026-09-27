/**
 * The canvas does not clip its own drawing.
 *
 * This is the gate for the second half of the defect the user reported — "cant see the bottom ones its cut
 * off". The page-level half was closed by UI-005 and is gated by `ui005-layout.spec.ts`, which deliberately
 * excludes everything inside `.canvas-host` because the canvas is pannable. That exclusion is exactly why
 * this defect survived it: the canvas was clipping its own contents, and no test was looking.
 *
 * What was measured on the merged tree at 1440x900 with the example loaded: React Flow marks its pane with
 * the class `selection` whenever drag-selection is enabled, and the workbench's selection overlay had
 * claimed `.selection` for a 336px panel with `max-height: min(74vh, 640px)` and `overflow: hidden`. The
 * pane inherited the lot, so it was 640px tall inside an 808px canvas: the bottom card ("Read replica") was
 * sliced through the middle at y=640 and the 168px below it was an empty grid band. `fitView` was innocent —
 * it had fitted the document into the full 808px it can see. The overlay's classes are namespaced
 * (`selection-panel`) and the pane is pinned to the canvas box.
 *
 * The assertions below measure geometry from a real browser, in the style of `ui005-layout.spec.ts`: for
 * every card, every ancestor inside the canvas that hides its overflow must contain the card whole. That
 * catches the pane collision, a `max-height` on any wrapper, and the canvas's own `overflow: hidden` at
 * once — and it keeps catching them after the fit policy (`graph/fit.ts`) changes the numbers.
 *
 * The captures this gate inspects are written to ignored `test-results/ui-007/`.
 */

import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page } from "@playwright/test";

const EVIDENCE = join(process.cwd(), "test-results", "ui-007");

const VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1280x720", width: 1280, height: 720 },
] as const;

const THEMES = ["dark", "light"] as const;

/** The two architectures the template pass opens: the widest and the deepest of the six. */
const TEMPLATES = [
  { id: "graph-arch-video-platform", nodes: 25 },
  { id: "graph-arch-cloud-control-plane", nodes: 25 },
] as const;

test.beforeAll(() => {
  mkdirSync(EVIDENCE, { recursive: true });
});

/** Opens the workbench and loads the worked example through the validator, as a person would. */
async function loadExample(page: Page, expected = 8): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("canvas-host")).toBeVisible();
  await page.getByTestId("load-example").click();
  await page.getByTestId("view-simulate").click();
  // An unreachable validator is offered as a choice, exactly as a person would be offered it.
  const apply = page.getByRole("button", { name: "Apply unverified" });
  await apply.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if (await apply.isVisible().catch(() => false)) {
    await apply.click();
  }
  await expect
    .poll(async () => await page.locator(".graph-node").count(), { timeout: 60_000 })
    .toBe(expected);
  // Let the entry animation and the fit settle before measuring.
  await page.waitForTimeout(1200);
}

/** Opens one of the reference architectures from the empty state, through the validator. */
async function loadTemplate(page: Page, id: string, nodes: number): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("canvas-host")).toBeVisible();
  await page.getByTestId(`template-${id}`).click();
  const apply = page.getByRole("button", { name: "Apply unverified" });
  await apply.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if (await apply.isVisible().catch(() => false)) {
    await apply.click();
  }
  await expect
    .poll(async () => await page.locator(".graph-node").count(), { timeout: 90_000 })
    .toBe(nodes);
  await page.waitForTimeout(1200);
}

/**
 * The geometry the defect lived in.
 *
 * Returns the offenders rather than asserting inside the browser, so a failure names the card and the box
 * that cut it instead of a boolean. The walk is over the card's real ancestors: an element that merely
 * exists near the card (an interior bar, a minimap, a connection handle) cannot clip it, and only an
 * ancestor with hidden overflow can.
 */
async function measure(page: Page) {
  return await page.evaluate(() => {
    const round = (value: number) => Math.round(value * 100) / 100;
    const rectOf = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return { top: round(rect.top), right: round(rect.right), bottom: round(rect.bottom), left: round(rect.left) };
    };
    const label = (element: Element) => (element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 32);

    const host = document.querySelector(".canvas-host");
    const canvasRect = host === null ? null : rectOf(host);
    const pane = document.querySelector(".react-flow__pane");
    const paneStyle = pane === null ? null : getComputedStyle(pane);

    /** Every ancestor between a card and the canvas that hides the overflow it would paint into. */
    const clippers = (card: Element) => {
      const found: { element: Element; rect: ReturnType<typeof rectOf> }[] = [];
      for (let parent = card.parentElement; parent !== null; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        const hides =
          style.overflowX === "hidden" ||
          style.overflowX === "clip" ||
          style.overflowY === "hidden" ||
          style.overflowY === "clip";
        if (hides) {
          found.push({ element: parent, rect: rectOf(parent) });
        }
        if (parent === host) {
          break;
        }
      }
      return found;
    };

    const cut: { card: string; by: string; cardBox: ReturnType<typeof rectOf>; clipBox: ReturnType<typeof rectOf> }[] = [];
    const cards: { label: string; box: ReturnType<typeof rectOf> }[] = [];
    for (const card of document.querySelectorAll(".graph-node")) {
      const box = rectOf(card);
      cards.push({ label: label(card), box });
      for (const clipper of clippers(card)) {
        // A whole pixel of tolerance: a fractional transform rounds either way, and a card flush against
        // the edge is not a card that is cut.
        const outside =
          box.top < clipper.rect.top - 1 ||
          box.bottom > clipper.rect.bottom + 1 ||
          box.left < clipper.rect.left - 1 ||
          box.right > clipper.rect.right + 1;
        if (outside) {
          cut.push({
            card: label(card),
            by:
              clipper.element.tagName.toLowerCase() +
              (typeof clipper.element.className === "string" && clipper.element.className.trim() !== ""
                ? `.${clipper.element.className.trim().split(/\s+/).slice(0, 2).join(".")}`
                : ""),
            cardBox: box,
            clipBox: clipper.rect,
          });
        }
      }
    }

    const viewport = document.querySelector(".react-flow__viewport");
    const zoom =
      viewport === null ? null : Math.round(new DOMMatrix(getComputedStyle(viewport).transform).a * 1000) / 1000;
    const content =
      cards.length === 0
        ? null
        : {
            top: Math.min(...cards.map((entry) => entry.box.top)),
            bottom: Math.max(...cards.map((entry) => entry.box.bottom)),
            left: Math.min(...cards.map((entry) => entry.box.left)),
            right: Math.max(...cards.map((entry) => entry.box.right)),
          };

    return {
      canvas: canvasRect,
      pane:
        pane === null || paneStyle === null
          ? null
          : {
              box: rectOf(pane),
              clientHeight: pane.clientHeight,
              maxHeight: paneStyle.maxHeight,
              borderRadius: paneStyle.borderRadius,
              boxShadow: paneStyle.boxShadow,
            },
      zoom,
      cardCount: cards.length,
      content,
      cut,
      selectionOverlayClasses: [...document.querySelectorAll('[data-testid="selection-overlay"]')].map(
        (element) => (typeof element.className === "string" ? element.className : ""),
      ),
      elementsClaimingSelectionClass: [...document.querySelectorAll(".selection")].map(
        (element) => `${element.tagName.toLowerCase()}.${typeof element.className === "string" ? element.className : ""}`,
      ),
    };
  });
}

for (const viewport of VIEWPORTS) {
  test.describe(`the canvas at ${viewport.name}`, () => {
    for (const theme of THEMES) {
      test(`${theme}: no card is cut by the canvas it is drawn in`, async ({ page }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.addInitScript((value) => {
          window.localStorage.setItem("azmuth-hld.theme", value);
        }, theme);
        await loadExample(page);

        const measured = await measure(page);

        // The pane the cards are drawn in is the canvas, not a clamped panel: this is the regression.
        expect(measured.pane).not.toBeNull();
        expect(measured.pane?.maxHeight).toBe("none");
        expect(measured.pane?.borderRadius).toBe("0px");
        expect(measured.pane?.boxShadow).toBe("none");
        expect(measured.pane?.clientHeight).toBe((measured.canvas?.bottom ?? 0) - (measured.canvas?.top ?? 0));
        expect(Math.abs((measured.pane?.box.bottom ?? 0) - (measured.canvas?.bottom ?? 0))).toBeLessThanOrEqual(1);
        expect(Math.abs((measured.pane?.box.top ?? 0) - (measured.canvas?.top ?? 0))).toBeLessThanOrEqual(1);

        // The measured assertion: every card whole, inside every box that could cut it.
        expect(measured.cardCount).toBe(8);
        expect(measured.cut).toEqual([]);

        // The document is inside the canvas with the fit's gutter, on both axes, not touching an edge.
        expect(measured.content).not.toBeNull();
        expect(measured.content?.top ?? -1).toBeGreaterThanOrEqual((measured.canvas?.top ?? 0) + 1);
        expect(measured.content?.bottom ?? Number.MAX_SAFE_INTEGER).toBeLessThanOrEqual((measured.canvas?.bottom ?? 0) - 1);
        expect(measured.content?.left ?? -1).toBeGreaterThanOrEqual((measured.canvas?.left ?? 0) + 1);
        expect(measured.content?.right ?? Number.MAX_SAFE_INTEGER).toBeLessThanOrEqual((measured.canvas?.right ?? 0) - 1);

        // The class the pane collided with belongs to React Flow and to nobody else.
        expect(measured.selectionOverlayClasses).toEqual([]);
        expect(measured.elementsClaimingSelectionClass).toEqual(["div.react-flow__pane draggable selection"]);

        await page.screenshot({
          path: join(EVIDENCE, `01-example-${viewport.name}-${theme}.png`),
          fullPage: false,
        });
      });
    }
  });
}

test.describe("a resize never leaves a card cut", () => {
  for (const from of VIEWPORTS) {
    for (const to of VIEWPORTS) {
      if (from.name === to.name) {
        continue;
      }
      test(`${from.name} to ${to.name}, after the document is loaded`, async ({ page }) => {
        await page.setViewportSize({ width: from.width, height: from.height });
        await loadExample(page);
        const before = await measure(page);
        expect(before.cut).toEqual([]);

        await page.setViewportSize({ width: to.width, height: to.height });
        await page.waitForTimeout(800);
        const after = await measure(page);

        // React Flow keeps its transform across a container resize; the canvas re-fits while the view is
        // still the fit's, so the document is whole again in the new box.
        expect(after.cut).toEqual([]);
        expect(after.content?.top ?? -1).toBeGreaterThanOrEqual((after.canvas?.top ?? 0) + 1);
        expect(after.content?.bottom ?? Number.MAX_SAFE_INTEGER).toBeLessThanOrEqual((after.canvas?.bottom ?? 0) - 1);
        expect(after.pane?.clientHeight).toBe((after.canvas?.bottom ?? 0) - (after.canvas?.top ?? 0));

        await page.screenshot({
          path: join(EVIDENCE, `02-resize-${from.name}-to-${to.name}-dark.png`),
          fullPage: false,
        });
      });
    }
  }
});

test.describe("a reference architecture is not cut either", () => {
  for (const template of TEMPLATES) {
    for (const viewport of VIEWPORTS) {
      test(`${template.id} at ${viewport.name}`, async ({ page }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await loadTemplate(page, template.id, template.nodes);
        await page.getByRole("button", { name: "Canvas tools" }).click();
        await page.getByRole("button", { name: "Overview" }).click();
        await page.waitForTimeout(150);
        const measured = await measure(page);
        expect(measured.cardCount).toBe(template.nodes);
        expect(measured.cut).toEqual([]);
        expect(measured.content?.top ?? -1).toBeGreaterThanOrEqual((measured.canvas?.top ?? 0) + 1);
        expect(measured.content?.bottom ?? Number.MAX_SAFE_INTEGER).toBeLessThanOrEqual((measured.canvas?.bottom ?? 0) - 1);
        expect(measured.content?.left ?? -1).toBeGreaterThanOrEqual((measured.canvas?.left ?? 0) + 1);
        expect(measured.content?.right ?? Number.MAX_SAFE_INTEGER).toBeLessThanOrEqual((measured.canvas?.right ?? 0) - 1);
        await page.screenshot({
          path: join(EVIDENCE, `03-${template.id}-${viewport.name}-dark.png`),
          fullPage: false,
        });
      });
    }
  }
});

/**
 * The other half of the report: the ribbon.
 *
 * With a playable trace and nobody followed, the ribbon used to be a full-width strip explaining how to
 * follow one. On a canvas nobody had touched it read as a dead band across the bottom of the drawing, and
 * it sat over the bottom card: measured at 1280x720 it spanned y=584..616 while the bottom card ended at
 * y=611, so it covered it. It is off the canvas until there is a life to draw on it; what it used to say
 * lives in the bar, on the "no request followed" state it describes. Following a request — the point of the
 * feature — is untouched, and asserted here so the band cannot come back by deleting the feature.
 */
test.describe("the ribbon", () => {
  test("is off the canvas until a request is followed, then draws that request's life", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loadExample(page);

    // The run has a playable trace, and nothing is followed on it.
    await expect(page.getByTestId("overlay-run-badge")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("ribbon")).toHaveCount(0);
    // The instruction is still on the surface, on the bar's own "no request followed" state.
    await expect(page.getByTestId("bar-follow")).toContainText("no request followed");
    await expect(page.getByTestId("bar-follow")).toContainText("press T, F or X");

    // Nothing painted outside the canvas covers the bottom card while the canvas is at rest either: the
    // band is gone, not hidden behind a card. Measured, because a strip that covers the bottom card is the
    // other half of "cant see the bottom ones".
    const covering = await page.locator(".app__stage").evaluate((stage) => {
      const host = stage.querySelector(".canvas-host");
      const cards = [...document.querySelectorAll(".graph-node")];
      const bottom = cards.reduce((lowest, card) => Math.max(lowest, card.getBoundingClientRect().bottom), 0);
      const bottomCard = cards.find((card) => Math.abs(card.getBoundingClientRect().bottom - bottom) < 0.5);
      if (bottomCard === undefined || host === null) {
        return [{ cls: "no-cards", overlapY: 0 }];
      }
      const cardBox = bottomCard.getBoundingClientRect();
      const covering: { cls: string; overlapY: number }[] = [];
      for (const element of stage.querySelectorAll("*")) {
        if (host.contains(element)) {
          continue;
        }
        const style = getComputedStyle(element);
        const painted =
          style.backgroundColor !== "rgba(0, 0, 0, 0)" || style.boxShadow !== "none" || style.backgroundImage !== "none";
        if (!painted) {
          continue;
        }
        const box = element.getBoundingClientRect();
        const overlapX = Math.min(box.right, cardBox.right) - Math.max(box.left, cardBox.left);
        const overlapY = Math.min(box.bottom, cardBox.bottom) - Math.max(box.top, cardBox.top);
        if (box.width > 2 && box.height > 2 && overlapX > 1 && overlapY > 1) {
          covering.push({ cls: String(element.className), overlapY: Math.round(overlapY) });
        }
      }
      return covering;
    });
    expect(covering).toEqual([]);

    // One key, and the ribbon is there with the request's own numbers.
    await page.keyboard.press("f");
    await expect(page.getByTestId("ribbon")).toBeVisible();
    await expect(page.getByTestId("ribbon-match")).toContainText("sum to the reported end to end");
    const segments = page.locator('[data-testid^="ribbon-segment-"]');
    expect(await segments.count()).toBeGreaterThan(2);

    // The bar's state label reports the request it is now following instead of the instruction.
    await expect(page.getByTestId("bar-follow")).toContainText("following #");
    await expect(page.getByTestId("bar-follow")).not.toContainText("press T, F or X");

    // Following a request still moves the canvas to its stations, and the ribbon is one band, not two.
    await expect(page.getByTestId("ribbon")).toHaveCount(1);

    await page.screenshot({ path: join(EVIDENCE, "04-ribbon-followed-1440x900-dark.png"), fullPage: false });
  });

  test("leaves the canvas whole while a request is followed", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loadExample(page);
    await page.keyboard.press("f");
    await expect(page.getByTestId("ribbon")).toBeVisible();
    await page.waitForTimeout(600);
    // The ribbon is an overlay, not a region: it must not have resized the canvas the cards are fitted in.
    const measured = await measure(page);
    expect(measured.cut).toEqual([]);
    expect(measured.pane?.clientHeight).toBe((measured.canvas?.bottom ?? 0) - (measured.canvas?.top ?? 0));
  });
});
