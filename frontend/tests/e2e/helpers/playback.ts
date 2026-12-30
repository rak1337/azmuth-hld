import { expect, type Page } from "@playwright/test";

/** Seek through the real range control; fill() is intended for text inputs. */
export async function seekPlayback(page: Page, positionMs: number): Promise<void> {
  const slider = page.getByTestId("transport-scrubber");
  await expect(slider).toBeEnabled();
  const maximum = Number(await slider.getAttribute("max"));
  if (!Number.isInteger(positionMs) || positionMs < 0 || positionMs > maximum) {
    throw new Error(`Requested playhead ${positionMs} exceeds the covered window ${maximum}`);
  }
  await slider.press("Home");
  const value = () => slider.inputValue().then(Number);
  // PageUp advances by a browser-defined larger step. Read each result rather than assume its size.
  let step = 0;
  while (await value() + step < positionMs) {
    const before = await value();
    await slider.press("PageUp");
    const after = await value();
    if (after <= before) throw new Error("Playhead did not respond to keyboard seeking");
    step = after - before;
  }
  // Finish from whichever side is nearer: one more large step and back, or forward from here.
  if (positionMs - (await value()) > step / 2) await slider.press("PageUp");
  while (await value() !== positionMs) {
    const before = await value();
    await slider.press(before > positionMs ? "ArrowLeft" : "ArrowRight");
    if (await value() === before) throw new Error("Playhead did not respond to fine seeking");
  }
  await expect(slider).toHaveValue(String(positionMs));
  await expect(page.getByTestId("transport-time")).toHaveText(`${positionMs} ms`);
}
