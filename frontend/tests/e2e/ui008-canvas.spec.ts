import { seekPlayback } from "./helpers/playback";
import { loadWebServiceExample, selectReferenceTemplate } from "./helpers/templates";
import { test, expect, type Page } from '@playwright/test';

async function example(page: Page) {
  await page.goto('/');
  await loadWebServiceExample(page);
  await expect(page.locator('.graph-node')).toHaveCount(8);
  await page.getByTestId('view-simulate').click();
  await expect(page.getByTestId('overlay-run-badge')).toBeVisible();
  await page.mouse.move(10, 60);
}

for (const [width, height] of [[1440, 900], [1280, 720]]) {
  for (const theme of ['dark']) {
    test(`compact canvas ${width}x${height} ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({width: width!, height: height!});
      await example(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(page.locator('.graph-edge__label')).toHaveCount(0);
      await expect(page.locator('.graph-node .interior')).toHaveCount(0);
      const metrics = await page.locator('.graph-node').evaluateAll(nodes => nodes.map(node => {
        const style = getComputedStyle(node), r = node.getBoundingClientRect();
        return {height:parseFloat(style.height), top:r.top, bottom:r.bottom, left:r.left, right:r.right};
      }));
      for (const m of metrics) {
        expect(m.height).toBeLessThanOrEqual(120);
        expect(m.top).toBeGreaterThanOrEqual(56);
        expect(m.bottom).toBeLessThanOrEqual(height! - 56);
        expect(m.left).toBeGreaterThanOrEqual(0);
        expect(m.right).toBeLessThanOrEqual(width!);
      }
      await page.screenshot({path:info.outputPath(`canvas-${theme}-${width}.png`)});
      await page.locator('.react-flow__node', {hasText:'Primary database'}).click();
      await expect(page.getByRole('region', {name:'Component interior'})).toBeVisible();
      await expect(page.getByTestId('interior-figure-utilisation')).toHaveText('969 ‰');
      const labelCount = await page.locator('.graph-edge__label').count();
      expect(labelCount).toBeGreaterThan(0);
      expect(labelCount).toBeLessThan(10);
      await page.screenshot({path:info.outputPath(`selected-${theme}-${width}.png`)});
    });
  }
}

test('pan, drag, undo, rename and inspect a relationship', async ({page}) => {
  await example(page);
  await page.getByRole('button', {name:'Canvas tools'}).click();
  await page.getByRole('button', {name:'Add component',exact:true}).click();
  await expect(page.getByTestId('command-palette')).toBeVisible();
  await page.keyboard.press('Escape');
  const pane = page.locator('.react-flow__viewport');
  const before = await pane.getAttribute('style');
  const host = (await page.getByTestId('canvas-host').boundingBox())!;
  await page.mouse.move(host.x+48, host.y+host.height-120); await page.mouse.down();
  await page.mouse.move(host.x+108, host.y+host.height-90, {steps:8}); await page.mouse.up();
  expect(await pane.getAttribute('style')).not.toBe(before);
  await page.getByRole('button', {name:'Whole map', exact:true}).click();
  const node = page.locator('.react-flow__node', {hasText:'Application tier'});
  const original = await node.getAttribute('style');
  const box = (await node.boundingBox())!;
  await page.mouse.move(box.x+70,box.y+25); await page.mouse.down(); await page.mouse.move(box.x+94,box.y+49,{steps:8});await page.mouse.up();
  expect(await node.getAttribute('style')).not.toBe(original);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(node).toHaveAttribute('style', original!);
  await node.click();
  await page.getByRole('textbox',{name:'Name',exact:true}).fill('Application tier — long descriptive service name');
  await page.getByRole('textbox',{name:'Name',exact:true}).press('Enter');
  await expect(page.locator('.graph-node__label[title="Application tier — long descriptive service name"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.locator('.react-flow__edge').first().click({force:true});
  await expect(page.getByRole('combobox',{name:'Kind of relationship'})).toBeVisible();
});

test('reduced motion keeps detail and playback available', async ({page}, info) => {
  await page.emulateMedia({reducedMotion:'reduce'});
  await example(page);
  await seekPlayback(page, 500);
  await page.locator('.react-flow__node',{hasText:'Primary database'}).click();
  await expect(page.getByTestId('interior-figure-waiting')).toHaveText('4');
  await expect(page.getByTestId('traffic-canvas')).toBeVisible();
  await page.screenshot({path:info.outputPath('reduced-motion.png')});
});

test('large architecture fits and supports focused inspection', async ({page}, info) => {
  await page.setViewportSize({width:1280,height:720});
  await page.goto('/');
  await selectReferenceTemplate(page, "graph-arch-video-platform");
  await expect(page.locator('.graph-node')).toHaveCount(25);
  await page.getByTestId('view-simulate').click();
  await expect(page.getByTestId('overlay-run-badge')).toBeVisible();
  await page.mouse.move(10,60);
  await expect(page.locator('.graph-edge__label')).toHaveCount(0);
  await page.screenshot({path:info.outputPath('video-platform.png')});
  await page.locator('.react-flow__node',{hasText:'Upload intake'}).click();
  await expect(page.getByRole('region',{name:'Component interior'})).toBeVisible();
});

test('playhead changes do not move the status strip or component boxes', async ({page}) => {
  await example(page);
  const geometry = () => page.locator('.graph-node, .sim-overlay__strip').evaluateAll(nodes => nodes.map(node => {
    const r = node.getBoundingClientRect(); return [r.x, r.y, r.width, r.height];
  }));
  const before = await geometry();
  for (const position of ['100','500','1000']) {
    await seekPlayback(page, Number(position));
    expect(await geometry()).toEqual(before);
  }
});
