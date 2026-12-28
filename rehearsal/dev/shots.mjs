// Takes the pictures in screens/ from the preview (npm run preview, in another terminal), of the made-up conversations in
// talks.mjs: node dev/shots.mjs [folder].
import { createRequire } from "node:module";
import path from "node:path";
import { discount, news, raise, state } from "./talks.mjs";
const { chromium } = createRequire(import.meta.url)("@playwright/test");
const out = path.resolve(process.argv[2] ?? path.join(path.dirname(new URL(import.meta.url).pathname), "../screens"));
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: "chrome" });
const shot = async (name, scenes, act) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.25 });
  await page.goto(process.env.PREVIEW ?? "http://localhost:4412/");
  await page.evaluate((s) => sessionStorage.setItem("state", JSON.stringify(s)), state(...scenes));
  await page.reload();
  await page.locator("#say").getByText(/\w/).first().waitFor();
  await act(page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 88 });
  await page.close();
};
const mind = (page) => page.locator("#mind").click(), START = [[1, 1], [0, 0]];
await Promise.all([
  shot("1", [raise([[1, 1], [0, 0, 0]]), discount(), news()], mind),
  shot("2", [raise([...START, [2]]), discount(), news()], async () => {}),
  shot("3", [news([[1, 1], [0, 2]]), raise(), discount()], mind),
]);
await browser.close();
