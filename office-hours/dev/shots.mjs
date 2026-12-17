// The pictures of the Community page's carousel, taken from the preview's made-up teammates and agent (nothing of a
// real session): 1600 by 1000, as the carousel shows them. Run the preview first (node dev/preview.mjs 4395), then:
// node dev/shots.mjs. CHROMIUM names another browser to launch.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, "../screens");
const base = process.env.PREVIEW ?? "http://localhost:4395/page.html";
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

// 1: the host's room: one answer given, another question waiting to be let through.
await page.goto(`${base}?busy=1`);
await page.getByLabel("What to ask about").fill("lobby");
await page.getByLabel("What to ask about").press("Enter");
const theo = page.locator(".q", { hasText: "How does Lobby decide" });
await theo.getByRole("button", { name: "Let through" }).click();
await theo.locator(".q-status", { hasText: "Answered" }).waitFor();
await page.locator(".q", { hasText: "session going stale" }).waitFor();
await shoot(1);

// 2: a guest watching the answer to their question come in.
await page.goto(`${base}?as=guest&quiet=1`);
await page.getByLabel("Your question").fill("Why are Lobby's own pages plain TypeScript, with no framework?");
await page.getByRole("button", { name: "Ask", exact: true }).click();
await page.locator(".answer-text", { hasText: "empty dependencies" }).waitFor();
await shoot(2);

// 3: before a session, with the answers kept on this Mac.
await page.goto(`${base}?as=none`);
await page.locator(".past-item").first().waitFor();
await page.locator(".past-item summary").first().click();
await shoot(3);
await browser.close();
