import { chromium } from "@playwright/test";
const OUT = "/Users/5thdimension/Documents/ChatGPT/azmuth-hld/.worktrees/ui-006/docs/10-project/evidence/ui-006";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: [] });
const page = await ctx.newPage();
const shot = async (name) => { await page.screenshot({ path: `${OUT}/${name}.png` }); console.log(name); };
const theme = async (t) => { await page.evaluate((x) => localStorage.setItem("azmuth-hld.theme", x), t); await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(500); };
const example = async () => { await page.getByTestId("load-example").click(); await page.waitForTimeout(2200); };
const present = async (i) => { await page.getByTestId("present-toggle").click(); for (let n=0;n<i;n++){ await page.getByTestId("present-next").click(); await page.waitForTimeout(320); } await page.waitForTimeout(400); };

await page.goto("http://127.0.0.1:5195/", { waitUntil: "networkidle" });
await page.waitForTimeout(600);

// --- first run, dark and light
await shot("01-first-run-dark");
await theme("light");
await shot("02-first-run-light");

// --- the empty export menu, showing the disabled drawing exports with their reason
await page.getByTestId("export-trigger").click();
await page.waitForTimeout(250);
await shot("03-first-run-export-menu-light");
await page.keyboard.press("Escape");

// --- the example, dark
await theme("dark");
await example();
await shot("04-example-dark");

// --- export menu open, dark and light
await page.getByTestId("export-trigger").click();
await page.waitForTimeout(250);
await shot("05-export-menu-dark");
await page.keyboard.press("Escape");

// --- presentation, dark: first and a middle step
await present(0);
await shot("06-present-first-dark");
await page.getByTestId("present-next").click();
await page.getByTestId("present-next").click();
await page.waitForTimeout(400);
await shot("07-present-third-dark");
// --- the last step, where the panel used to cover the component completely
for (let n=0;n<2;n++){ await page.getByTestId("present-next").click(); await page.waitForTimeout(300); }
await page.getByTestId("present-next").click();
await page.waitForTimeout(400);
await shot("08-present-last-dark");
await page.keyboard.press("Escape");

// --- the light theme, the same run
await theme("light");
await example();
await shot("09-example-light");
await present(2);
await shot("10-present-third-light");
await page.keyboard.press("Escape");

// --- a share link that cannot be read
await theme("dark");
await page.goto("http://127.0.0.1:5195/#d=1.damagedpayload", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await shot("11-damaged-share-link-dark");

// --- the clipboard refused: the fallback field
await page.goto("http://127.0.0.1:5195/", { waitUntil: "networkidle" });
await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("refused")); });
await example();
await page.getByTestId("share-link").click();
await page.waitForTimeout(500);
await shot("12-share-fallback-dark");

// --- crops: the header cluster, a card, the relationship list
await page.goto("http://127.0.0.1:5195/", { waitUntil: "networkidle" });
await example();
await page.locator(".tools").screenshot({ path: `${OUT}/13-crop-tools-dark.png` }).catch(()=>{});
await page.screenshot({ path: `${OUT}/13-crop-tools-dark.png`, clip: { x: 1090, y: 0, width: 350, height: 48 } });
await page.locator(".graph-node", { hasText: "Primary database" }).first().screenshot({ path: `${OUT}/14-crop-card-database-dark.png` });
await page.locator(".graph-node", { hasText: "Edge load balancer" }).first().screenshot({ path: `${OUT}/15-crop-card-balancer-dark.png` });
await page.locator(".palette__relationships").screenshot({ path: `${OUT}/16-crop-relationships-dark.png` });
await page.locator(".tree").screenshot({ path: `${OUT}/17-crop-tree-dark.png` });

await browser.close();
