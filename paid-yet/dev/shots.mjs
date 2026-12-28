// The pictures of the Community page's carousel, taken from the example and the made-up invoices: 1600 by 1000. Run the
// preview first (node dev/preview.mjs), then: node dev/shots.mjs. PW_CHROMIUM names another browser to launch.
import { chromium } from "@playwright/test";

const out = new URL("../screens/", import.meta.url).pathname, base = process.env.PREVIEW ?? "http://localhost:4416";
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: "chrome" }), args: process.env.NO_SANDBOX ? ["--no-sandbox"] : [] });
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 1600 / 1120, colorScheme: "light", locale: "en-US" });
const store = `shots${Date.now()}`, button = (name) => page.getByRole("button", { name, exact: typeof name === "string" }), day = "2026-12-14";
const shoot = async (n) => { await page.mouse.move(0, 0); await page.waitForTimeout(900); await page.screenshot({ path: `${out}${n}.jpg`, type: "jpeg", quality: 88 }); };

await page.goto(`${base}/page.html?store=${store}&day=${day}&picked`);
await button("Read them").click();
await page.getByLabel(/^Fern & Fable Studio/).check();
await button("That's me").click();
// Two of the made-up files are there for the tests, not for a picture.
await page.evaluate(async () => {
  const { state } = window.lobby;
  for (const k of (await state.keys()).filter((x) => x.startsWith("inv."))) { const i = await state.get(k); if (/v2|CN-7|084|085|\.md|\.docx|copy|099/.test(i.path)) await state.remove(k); }
  await state.set("missed", []);
});
await page.goto(`${base}/page.html?store=${store}&day=${day}`);
await page.locator(".sum").first().waitFor();
await shoot(1);
await page.locator("button.row", { hasText: "2026-101" }).click();
await page.locator(".mark").first().waitFor({ state: "attached" });
await page.locator(".fact", { hasText: "Amount" }).hover();
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}2.jpg`, type: "jpeg", quality: 88 });
await button("All invoices").click();
await page.goto(`${base}/page.html?store=${store}&day=${day}&picked`);
await page.getByRole("button", { name: "Write a reminder to Lantern Theatre" }).click();
await page.getByText("Worded by your agent.").waitFor();
await page.getByLabel("Anything to work in?").fill("Offer to split it in two payments");
await button("Reword").click();
await page.waitForFunction(() => document.querySelector("#r-body").value.includes("two payments"));
await shoot(3);
await browser.close();
