/**
 * The two regions fit the window, at 1440x900 and at 1280x720, in both themes.
 *
 * This is the gate for the defect the user reported: "cant see the bottom ones its cut off". Measured on the
 * surface before the two-region layout, the document was 911px tall inside a 900px box with
 * `overflow: hidden`, so 11px of content was clipped and unreachable, and the left rail stacked a 34-kind
 * palette, a system tree and a relationship list into a 4007px column with a 340px box inside it.
 *
 * The assertions are on geometry read from a real browser, not on CSS: the document may not overflow either
 * axis, no visible box outside the pannable canvas may extend past the viewport, and no element outside the
 * canvas may hide content it cannot scroll back to. The pannable canvas is excluded because its content is
 * reachable by panning and zooming, which is the canvas's whole interaction; `ui-visually-hidden` is
 * excluded because clipping it is what makes it accessible.
 *
 * The captures this gate inspects are written to `docs/10-project/evidence/ui-005/`.
 */

import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page } from "@playwright/test";

const EVIDENCE = join(process.cwd(), "test-results", "ui-005-current");

const VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1280x720", width: 1280, height: 720 },
] as const;

const THEMES = ["dark", "light"] as const;

test.beforeAll(() => {
  mkdirSync(EVIDENCE, { recursive: true });
});

/** Opens the workbench, loads the worked example through the validator, and waits for its cards. */
async function loadExample(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("canvas-host")).toBeVisible();
  await page.getByTestId("load-example").click();
  // An unreachable validator is offered as a choice, exactly as a person would be offered it.
  const apply = page.getByRole("button", { name: "Apply unverified" });
  await apply.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if (await apply.isVisible().catch(() => false)) {
    await apply.click();
  }
  await expect
    .poll(async () => await page.locator(".graph-node").count(), { timeout: 60_000 })
    .toBe(8);
  // Let the entry animation and the fit-view settle before measuring.
  await page.waitForTimeout(1200);
}

/**
 * Reads the geometry that the defect lived in.
 *
 * Returns the offenders rather than asserting inside the browser, so a failure names the element and its
 * numbers instead of a boolean.
 */
async function measure(page: Page) {
  return await page.evaluate(() => {
    const round = (value: number) => Math.round(value * 100) / 100;
    const describe = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return {
        selector:
          element.tagName.toLowerCase() +
          (element.id === "" ? "" : `#${element.id}`) +
          (typeof element.className === "string" && element.className.trim() !== ""
            ? `.${element.className.trim().split(/\s+/).slice(0, 2).join(".")}`
            : ""),
        text: (element.textContent ?? "").trim().slice(0, 48),
        rect: { top: round(rect.top), right: round(rect.right), bottom: round(rect.bottom), left: round(rect.left) },
        client: { width: element.clientWidth, height: element.clientHeight },
        scroll: { width: element.scrollWidth, height: element.scrollHeight },
      };
    };

    const canvasHost = document.querySelector(".canvas-host");
    /** The canvas is panned and zoomed, so its inner boxes are not judged by the viewport. */
    const inCanvas = (element: Element) => canvasHost !== null && element !== canvasHost && canvasHost.contains(element);
    /** UI-010's component list is independently scrollable; offscreen rows are reachable by scrolling. */
    const inLibraryList = (element: Element) => element.closest(".component-library__list") !== null && !element.classList.contains("component-library__list");
    /** Deliberately clipped: `clip-path` is how the visually-hidden utility removes a node from the page. */
    const hiddenUtility = (element: Element) =>
      element.classList.contains("ui-visually-hidden") ||
      element.closest(".ui-visually-hidden") !== null;
    const visible = (element: Element) => {
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
        return false;
      }
      const rect = element.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    };

    const beyondViewport: ReturnType<typeof describe>[] = [];
    const clipped: (ReturnType<typeof describe> & { axis: "x" | "y" })[] = [];
    for (const element of document.querySelectorAll("body *")) {
      if (inCanvas(element) || inLibraryList(element) || hiddenUtility(element) || !visible(element)) {
        continue;
      }
      const rect = element.getBoundingClientRect();
      // 1px of tolerance: a border or a fractional transform rounds either way.
      if (rect.bottom > window.innerHeight + 1 || rect.right > window.innerWidth + 1) {
        beyondViewport.push(describe(element));
      }
      const style = getComputedStyle(element);
      const hides = style.overflowY === "hidden" || style.overflowY === "clip";
      if (hides && element.scrollHeight > element.clientHeight + 1) {
        clipped.push({ ...describe(element), axis: "y" });
      }
      const hidesX = style.overflowX === "hidden" || style.overflowX === "clip";
      if (hidesX && element.scrollWidth > element.clientWidth + 1) {
        clipped.push({ ...describe(element), axis: "x" });
      }
    }

    const bar = document.querySelector(".bar");
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      document: {
        clientWidth: document.body.clientWidth,
        clientHeight: document.body.clientHeight,
        scrollWidth: document.body.scrollWidth,
        scrollHeight: document.body.scrollHeight,
        overflowX: getComputedStyle(document.body).overflowX,
        overflowY: getComputedStyle(document.body).overflowY,
      },
      bar:
        bar === null
          ? null
          : { clientWidth: bar.clientWidth, clientHeight: bar.clientHeight, scrollWidth: bar.scrollWidth, scrollHeight: bar.scrollHeight },
      beyondViewport,
      clipped,
    };
  });
}

for (const viewport of VIEWPORTS) {
  test.describe(`the two regions at ${viewport.name}`, () => {
    for (const theme of THEMES) {
      test(`${theme}: the document does not overflow and nothing is clipped`, async ({ page }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.addInitScript((value) => {
          window.localStorage.setItem("azmuth-hld.theme", value);
        }, theme);
        await loadExample(page);

        const measured = await measure(page);

        // The document is exactly the window on both axes. This is the 911-in-900 assertion.
        expect(measured.document.clientHeight).toBe(viewport.height);
        expect(measured.document.clientWidth).toBe(viewport.width);
        expect(measured.document.scrollHeight).toBe(measured.document.clientHeight);
        expect(measured.document.scrollWidth).toBe(measured.document.clientWidth);

        // The one bar fits its own content, so a control is never cut off inside it.
        expect(measured.bar).not.toBeNull();
        expect(measured.bar?.scrollWidth).toBe(measured.bar?.clientWidth);
        expect(measured.bar?.scrollHeight).toBeLessThanOrEqual((measured.bar?.clientHeight ?? 0) + 1);

        // Nothing outside the canvas is drawn past the fold, on either axis.
        expect(measured.beyondViewport).toEqual([]);

        // Nothing outside the canvas hides content it cannot scroll back to.
        expect(measured.clipped).toEqual([]);

        await page.screenshot({
          path: join(EVIDENCE, `12-merged-${viewport.name}-${theme}.png`),
          fullPage: false,
        });
      });
    }
  });
}

test.describe("the fixes that removed the cut-off", () => {
  test("a hidden tooltip does not inflate the document, and still appears on hover", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loadExample(page);

    /*
     * The tooltip box is created only while it is shown. Laid out at `opacity: 0` it reached past the
     * bottom of the window from the bar's controls and inflated the document by 12px that nobody could
     * see or reach.
     */
    await page.getByText("Workspace", { exact: true }).click();
    const hidden = await page.getByTestId("open-shortcuts").evaluate((element) => {
      const style = getComputedStyle(element, "::after");
      return { content: style.content, opacity: style.opacity };
    });
    expect(hidden.content === "none" || hidden.content === '""').toBe(true);
    expect(hidden.opacity).toBe("0");

    await page.getByTestId("open-shortcuts").hover();
    const shown = await page.getByTestId("open-shortcuts").evaluate((element) => {
      const style = getComputedStyle(element, "::after");
      return { content: style.content, opacity: style.opacity };
    });
    expect(shown.content).toContain("Keyboard shortcuts");
    expect(shown.opacity).toBe("1");

    // And the hover did not push the document past the fold after all.
    const after = await measure(page);
    expect(after.document.scrollHeight).toBe(after.document.clientHeight);
  });

  test("the status bar drops the graph identifier rather than cutting it", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await loadExample(page);

    await page.getByText("Workspace", { exact: true }).click();

    // At this width the row cannot hold every figure, so the identifier is removed. Removed is not cut:
    // a clipped figure is a figure a reader cannot finish reading.
    const groups = await page.evaluate(() =>
      [...document.querySelectorAll(".statusbar__group")].map((group) => ({
        clientWidth: group.clientWidth,
        scrollWidth: group.scrollWidth,
        text: (group.textContent ?? "").trim(),
      })),
    );
    for (const group of groups) {
      expect(group.scrollWidth).toBeLessThanOrEqual(group.clientWidth + 1);
    }
    expect(groups.some((group) => group.text.includes("components"))).toBe(true);

    // Document identifier is secondary in the workspace menu; Diagnostics retains it at every width.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(400);
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll(".statusbar__group")].map((group) => ({
        clientWidth: group.clientWidth,
        scrollWidth: group.scrollWidth,
        text: (group.textContent ?? "").trim(),
      })),
    );
    for (const group of wide) {
      expect(group.scrollWidth).toBeLessThanOrEqual(group.clientWidth + 1);
    }
    expect(wide.some((group) => group.text.includes("graph-web-service-example"))).toBe(true);
  });
});
