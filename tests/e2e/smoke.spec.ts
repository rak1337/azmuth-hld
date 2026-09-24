import { expect, test } from "@playwright/test";

/** The surface starts, renders its shell and reports no console errors. */
test("the workbench starts clean", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Untitled system" })).toBeVisible();
  await expect(page.locator(".react-flow")).toBeVisible();
  expect(errors).toEqual([]);
});
