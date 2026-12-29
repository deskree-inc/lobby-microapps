import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";

// The page and widget in a plain browser, through dev/preview.mjs: dist/ with a stand-in for window.lobby that runs
// dist/host.js beside the page, two made-up teammates whose agents are on air, and PR radar and Code city answering.
// Lobby itself runs only on macOS, and its shared sessions need a relay, so this is where the radio is played.
// CHROMIUM names another browser to launch.
const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = 4396;
const base = `http://localhost:${PORT}`;
let server: ChildProcess;
let browser: Browser;
let page: Page;
let errors: string[];

test.beforeAll(async () => {
  server = spawn(process.execPath, [path.join(here, "../dev/preview.mjs"), String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise<void>((resolve) => server.stdout!.once("data", () => resolve()));
  browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
});
test.afterAll(async () => { await browser?.close(); server?.kill(); });
test.beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
});
test.afterEach(async () => {
  expect(errors).toEqual([]);
  await page.close();
});

test("the crew's agents are on air, and the one collision shows with what PR radar and Code city say", async () => {
  await page.goto(`${base}/page.html`);
  await expect(page.locator(".net-text")).toHaveText("3 in the crew: Alex, Maya, Theo");
  await expect(page.locator(".agent")).toHaveCount(4);
  await expect(page.locator(".person-name")).toHaveText(["You", "Maya", "Theo"]);
  await expect(page.locator(".hits-title")).toHaveText("1 collision");
  const hit = page.locator(".hit");
  await expect(hit.locator(".chip")).toHaveText(["src/checkout/cart.ts"]);
  await expect(hit.locator(".side-of b")).toHaveText(["You · cart-totals", "Maya · payments-retry"]);
  await expect(hit.locator(".facts")).toContainText("src/checkout/cart.ts (11 commits)");
  await expect(hit.locator(".pr-link")).toHaveText("acme/shop#482");
  await expect(page.locator(".check-prs")).toContainText("2 open pull requests");
});

test("announcing by hand flags a new collision, and Clear takes it away", async () => {
  await page.goto(`${base}/page.html`);
  await expect(page.locator(".hit")).toHaveCount(1);
  await page.getByLabel("Files or folders").fill("src/ui/");
  await page.getByLabel("Project").fill("shop");
  await page.getByRole("button", { name: "Announce for 90 min" }).click();
  await expect(page.locator(".a-said")).toContainText("On air as by hand");
  await expect(page.locator(".hits-title")).toHaveText("2 collisions");
  await expect(page.locator(".hit").nth(1).locator(".side-of b")).toHaveText(["You · by hand", "Theo · header-redesign"]);
  await page.getByRole("button", { name: "Clear by hand" }).click();
  await expect(page.locator(".hits-title")).toHaveText("1 collision");
});

test("a teammate's agent that clears ends the collision; leaving keeps only this Mac's agents", async () => {
  await page.goto(`${base}/page.html`);
  await expect(page.locator(".hit")).toHaveCount(1);
  await page.evaluate(() => (window as any).__preview.toHost(1, { t: "clear", agent: "payments-retry" }));
  await expect(page.locator(".hits")).toBeHidden();
  await expect(page.locator(".agent")).toHaveCount(3);
  await page.getByRole("button", { name: "End crew" }).click();
  await expect(page.locator(".net-text")).toHaveText("This computer only");
  await expect(page.getByRole("button", { name: "Host a crew" })).toBeVisible();
  await expect(page.locator(".agent")).toHaveCount(1);
});

test("the widget shows the agents on air at small and medium size", async () => {
  await page.setViewportSize({ width: 150, height: 150 });
  await page.goto(`${base}/widget.html?as=none`);
  await expect(page.locator(".count")).toHaveText("1");
  await expect(page.locator(".what")).toHaveText("agent on air");
  await expect(page.locator(".list")).toBeHidden();
  await page.setViewportSize({ width: 314, height: 150 });
  await expect(page.locator(".list li")).toHaveCount(1);
  await expect(page.locator(".list .sub")).toHaveText("your cart-totals");
});
