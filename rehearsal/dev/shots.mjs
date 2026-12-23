// Takes the pictures in screens/ from the preview (npm run preview, in another terminal): node dev/shots.mjs [folder].
import { createRequire } from "node:module";
import path from "node:path";
const { chromium } = createRequire(import.meta.url)("@playwright/test");
const out = path.resolve(process.argv[2] ?? path.join(path.dirname(new URL(import.meta.url).pathname), "../screens"));
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: "chrome" });
const shot = async (name, act) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.25 });
  await page.goto("http://localhost:4412/");
  await page.locator("#say").getByText(/\w/).first().waitFor();
  await act(page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 88 });
  await page.close();
};
const pick = (page, i) => page.locator("#opts button").nth(i).click();
await Promise.all([
  shot("1", async (page) => { await pick(page, 0); await pick(page, 0); await page.locator("#mind").click(); }),
  shot("2", async (page) => { await page.locator("#tree g[role=button]").first().click(); await pick(page, 2); }),
  shot("3", async (page) => { await page.getByRole("button", { name: "Give a patient hard news" }).click(); await pick(page, 2); await page.locator("#mind").click(); }),
]);
await browser.close();
