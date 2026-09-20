import { expect, test } from "@playwright/test";

/**
 * BOOT-001 smoke journey.
 *
 * Both servers are real: Playwright starts the Rust API and the Vite dev server from
 * playwright.config.ts, and the health assertion only passes if the browser reached the API through
 * the dev proxy.
 */
test("workbench shell renders with explicit empty states and no console errors", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: "VisuLog" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "System tree" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Canvas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Inspector" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Causal timeline" })).toBeVisible();
  await expect(page.getByText(/^Empty\./)).toHaveCount(4);

  await expect(page.getByRole("status")).toContainText("API reached: visulog-api", {
    timeout: 20_000,
  });

  expect(consoleErrors).toEqual([]);
});

test("the primary control is reachable and operable by keyboard", async ({ page }) => {
  await page.goto("/");

  await page.keyboard.press("Tab");
  const recheck = page.getByRole("button", { name: "Recheck API" });
  await expect(recheck).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("API reached: visulog-api", {
    timeout: 20_000,
  });
});
