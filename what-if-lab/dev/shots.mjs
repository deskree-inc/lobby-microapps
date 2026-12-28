// Takes picture 4 of screens/ (a new decision) from the preview, with the made-up decisions in decisions.mjs behind it:
// 2560 by 1600. Run the preview first (npm run preview), then: node dev/shots.mjs. PW_CHROMIUM names another browser to
// launch. Pictures 1 to 3 were taken by hand.
import { chromium } from "@playwright/test";
import { LAB } from "./decisions.mjs";

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, colorScheme: "dark" });
await page.goto(`${process.env.PREVIEW ?? "http://localhost:4412"}/page.html`);
await page.evaluate((s) => sessionStorage.setItem("state", JSON.stringify(s)), LAB);
await page.reload();
await page.getByRole("button", { name: "New decision" }).click();
await page.waitForTimeout(4500);
await page.screenshot({ path: new URL("../screens/4.jpg", import.meta.url).pathname, type: "jpeg", quality: 88 });
await browser.close();
