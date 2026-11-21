import { expect, type Page } from "@playwright/test";

/**
 * Wait until the canvas has stopped moving: no finite animation or transition is running, and the viewport
 * transform and every card's box read the same across several frames. A fit view, an entry animation, a
 * presentation pan and a container resize all end this way, so a measurement taken after it reads the
 * layout a person would see, without guessing how long the motion lasts. Endless animations, such as a
 * pulsing badge, never finish, so they are left out.
 */
export async function waitForCanvasToSettle(page: Page, timeout = 10_000): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const read = () => {
            const viewport = document.querySelector(".react-flow__viewport");
            const cards = [...document.querySelectorAll(".graph-node")].map((card) => {
              const box = card.getBoundingClientRect();
              return `${box.x.toFixed(1)},${box.y.toFixed(1)},${box.width.toFixed(1)},${box.height.toFixed(1)}`;
            });
            return `${viewport ? getComputedStyle(viewport).transform : ""}|${cards.join(";")}`;
          };
          const moving = () =>
            document.getAnimations().some((animation) => animation.playState === "running" && animation.effect?.getTiming().iterations !== Infinity);
          const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          const before = read();
          for (let index = 0; index < 6; index++) await frame();
          return !moving() && read() === before;
        }),
      { timeout, intervals: [50] },
    )
    .toBe(true);
}
