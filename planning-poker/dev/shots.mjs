// The pictures of the Community page's carousel, taken from the preview's made-up people (nothing of a real
// session): 1600 by 1000, as the carousel shows them. Run the preview first (node dev/preview.mjs 4380), then:
// node dev/shots.mjs. CHROMIUM names another browser to launch.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, "../screens");
const base = process.env.PREVIEW ?? "http://localhost:4380/page.html";
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: "dark" });
const shoot = async (n) => {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  const png = path.join(out, `${n}.png`);
  await page.screenshot({ path: png });
  // JPEG, as the other microapps' pictures are (sips on macOS, else ImageMagick).
  const jpg = path.join(out, `${n}.jpg`);
  try { execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "85", png, "--out", jpg], { stdio: "ignore" }); }
  catch { execFileSync("convert", [png, "-quality", "85", jpg]); }
  execFileSync("rm", [png]);
};

// 1: the host's table, revealed, with one estimate already kept.
await page.goto(base);
const story = page.getByLabel("Story");
const hand = page.getByRole("group", { name: "Your card" });
await story.fill("Sign in with a passkey");
await story.press("Enter");
await hand.getByRole("button", { name: "8", exact: true }).click();
await page.locator(".tally", { hasText: "Everyone has voted." }).waitFor();
await page.getByRole("button", { name: "Reveal cards" }).click();
await page.getByRole("group", { name: "Settle the estimate" }).getByRole("button", { name: "8", exact: true }).click();
await page.getByRole("button", { name: "Save and next story" }).click();
await story.fill("Export invoices as CSV");
await story.press("Enter");
await hand.getByRole("button", { name: "5", exact: true }).click();
await page.locator(".tally", { hasText: "Everyone has voted." }).waitFor();
await page.getByRole("button", { name: "Reveal cards" }).click();
await shoot(1);

// 2: a guest's table while people vote.
await page.goto(`${base}?as=guest`);
await page.locator(".story-text", { hasText: "Export" }).waitFor();
await page.waitForTimeout(1500);
await page.getByRole("group", { name: "Your card" }).getByRole("button", { name: "8", exact: true }).click();
await shoot(2);

// 3: before a session, with the estimates kept on this Mac.
await page.goto(`${base}?as=none`);
await page.locator(".past-item").first().waitFor();
await shoot(3);
await browser.close();
