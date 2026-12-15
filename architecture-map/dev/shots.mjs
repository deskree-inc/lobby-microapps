// The pictures of the Community page's carousel, taken from the preview's made-up projects (nothing of a real one):
// 16:10, as the carousel shows them. Run the preview first (node dev/preview.mjs 4379), then: node dev/shots.mjs
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, "../screens");
const base = process.env.PREVIEW ?? "http://localhost:4379/";
const browser = await chromium.launch({ channel: "chrome" });
// (dark, as Lobby opens; the zoom hint left off)
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 2, colorScheme: process.env.SCHEME ?? "dark" });
const settle = () => page.waitForTimeout(900);

const openProject = async (name) => {
  await page.goto(base);
  await page.locator(".list button", { hasText: name }).click();
  await page.locator(".arch-part").first().waitFor();
  await page.addStyleTag({ content: ".hint { display: none !important; }" });
};
// (closer in, about the map's middle: ⌘ and the wheel, as a person zooms)
const zoom = async (ticks) => {
  const box = await page.locator(".stage").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down("Meta");
  for (let i = 0; i < ticks; i++) { await page.mouse.wheel(0, -100); await page.waitForTimeout(60); }
  await page.keyboard.up("Meta");
};
const pick = async (name) => {
  await page.locator('[data-menu="maps"]').click();
  await page.locator(".c-menu .mi", { has: page.locator(".name", { hasText: new RegExp(`^${name}$`) }) }).click();
  await page.locator('[data-menu="maps"]').and(page.locator(`[aria-label="Map: ${name}"]`)).waitFor({ timeout: 30_000 });
};
const fold = () => page.locator(".fold").click();
const list = (title) => page.locator(".card h4 button", { hasText: title }).click();
const shot = async (n) => {
  await page.mouse.move(1119, 699);   // (off every block, so none is lit by the pointer)
  await settle();
  const png = path.join(out, `${n}.png`), jpg = path.join(out, `${n}.jpg`);
  await page.screenshot({ path: png });
  // 1600 wide, as JPEG: sharp at the carousel's 640, and well under Lobby's 1 MB a picture
  execFileSync("sips", ["-Z", "1600", "-s", "format", "jpeg", "-s", "formatOptions", "85", png, "--out", jpg], { stdio: "ignore" });
  execFileSync("rm", [png]);
  console.log(jpg);
};

// 1. A project's system, the map alone: what runs, keeps state and is outside, and what passes between them.
await openProject("harborbook");
await fold();
await page.locator(".card .hide").click();
await zoom(1);
await shot(1);

// 2. One flow, drawn step by step, its steps in the panel.
await page.locator(".acts .show").click();
if ((await page.locator(".card h4 button", { hasText: "Flows" }).getAttribute("aria-expanded")) !== "true") await list("Flows");
const row = page.locator(".card li.item > button", { hasText: "A guest books a table" });
await row.click();
await page.locator(".card .draw-flow").click();
await page.locator('[aria-label^="Map: Flow"]').waitFor();
await shot(2);

// 3. What a person sees: the screens and the moves between them.
await openProject("clipdeck");
await pick("Screens");
await fold();
await shot(3);

await browser.close();
