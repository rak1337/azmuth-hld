import { expect, test } from "@playwright/test";

/** The course: open it, walk a lesson by keyboard, move a Try-it control, and carry the system into the Lab. */
test("a learner walks a lesson on engine numbers and opens it in the Lab", async ({ page }) => {
  await page.goto("/#/learn");
  await expect(page.getByTestId("course-map")).toBeVisible();
  await page.getByTestId("lesson-card-busy-vs-slow").click();

  const player = page.getByTestId("lesson-player");
  await expect(player).toBeVisible();
  await expect(page).toHaveURL(/#\/learn\/busy-vs-slow\/1$/);
  await expect(page.getByTestId("learn-timing-total")).toHaveText(/\d+(\.\d+)?\s*ms/);
  await expect(page.getByTestId("learn-p95")).toHaveText(/\d/);

  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/#\/learn\/busy-vs-slow\/2$/);
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/#\/learn\/busy-vs-slow\/3$/);

  const narration = page.getByTestId("learn-narration");
  await expect(narration).toContainText("can't keep up");
  const slider = page.getByTestId("learn-try-slider");
  await slider.focus();
  await slider.press("Home");
  await expect(narration).toContainText("Every part keeps up");
  await expect(page.getByTestId("learn-changes")).toBeVisible();

  await page.getByTestId("learn-back").click();
  await expect(page).toHaveURL(/#\/learn\/busy-vs-slow\/2$/);

  await page.getByTestId("learn-open-lab").click();
  await expect(page).toHaveURL(/#\/lab/);
  await expect(page.locator(".graph-node").first()).toBeVisible();
});

test("the Lab links back to the course, and an unknown lesson says so", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("bar-learn").click();
  await expect(page.getByTestId("course-map")).toBeVisible();
  await page.goto("/#/learn/no-such-lesson/1");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("lesson-player")).toHaveCount(0);
});

/** Learn and the Lab are two places in one app: each keeps where the reader was, and nothing is lost on the way. */
test("switching between Learn and the Lab keeps each place, and a chapter never silently replaces a design", async ({ page }) => {
  await page.goto("/#/learn/busy-vs-slow/2");
  await expect(page.getByTestId("lesson-player")).toBeVisible();
  await page.getByTestId("learn-open-lab").click();
  await expect(page).toHaveURL(/#\/lab$/);
  const title = page.locator(".bar__title");
  // The chapter's design loads after the route changes, so wait for its name before remembering it.
  const first = "Busy isn't slow";
  await expect(title).toHaveText(first);
  const nodes = await page.locator(".graph-node").count();
  expect(nodes).toBeGreaterThan(0);

  // Over to Learn: the tab returns to the chapter step that was open, not the start of the guide.
  await page.getByTestId("bar-learn").click();
  await expect(page).toHaveURL(/#\/learn\/busy-vs-slow\/2$/);
  await expect(page.getByTestId("lesson-player")).toBeVisible();

  // And back: the same design, still in Simulate.
  await page.getByTestId("tab-lab").click();
  await expect(page).toHaveURL(/#\/lab$/);
  await expect(page.locator(".graph-node")).toHaveCount(nodes);
  await expect(title).toHaveText(first);
  await expect(page.getByRole("button", { name: "Simulate", exact: true })).toHaveAttribute("aria-pressed", "true");

  // Opening another chapter over it offers the old design back.
  await page.goto("/#/learn/queues/2");
  await expect(page.getByTestId("lesson-player")).toBeVisible();
  await page.getByTestId("learn-open-lab").click();
  await expect(title).not.toHaveText(first);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(title).toHaveText(first);
});

test("a chapter's cheatsheet fills its numbers from engine runs and links back to the chapter", async ({ page }) => {
  await page.goto("/#/learn/caching/2");
  await expect(page.getByTestId("lesson-player")).toBeVisible();
  await page.getByTestId("open-cheatsheets").click();
  await expect(page).toHaveURL(/#\/learn\/sheets\/caching$/);
  const sheet = page.getByTestId("sheet-caching");
  await expect(sheet).toBeInViewport();
  await expect(sheet.getByRole("heading", { name: "Remember the answer" })).toBeVisible();
  await expect(sheet.locator(".learn-cheat__wait")).toHaveCount(0, { timeout: 20_000 });
  await expect(sheet.locator("tbody td").first()).toHaveText(/^\d+\/\d+$/);
  await sheet.getByRole("link", { name: "Open the chapter" }).click();
  await expect(page).toHaveURL(/#\/learn\/caching\/1$/);
});
