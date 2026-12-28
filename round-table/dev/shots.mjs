// The pictures of the Community page's carousel, taken from the preview (nothing of a real decision): 1600 by 1000,
// as the carousel shows them. Run the preview first (npm run preview), then: node dev/shots.mjs. PW_CHROMIUM names
// another browser to launch.
import path from "node:path";
import { chromium } from "@playwright/test";
import { state } from "./school.mjs";

const out = path.join(path.dirname(new URL(import.meta.url).pathname), "../screens");
const base = process.env.PREVIEW ?? "http://localhost:4424";
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await (await browser.newContext({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 1600 / 1200 })).newPage();
const shoot = async (n) => { await page.waitForTimeout(1600); await page.screenshot({ path: path.join(out, `${n}.jpg`), type: "jpeg", quality: 88 }); };

// 1: the made-up decision in school.mjs, with two facts on the table.
await page.goto(`${base}/page.html`);
await page.evaluate((s) => sessionStorage.setItem("state", JSON.stringify(s)), state());
await page.reload();
await page.locator(".card", { hasText: "School days" }).locator(".card-in").click();
await page.locator(".card", { hasText: "Test scores" }).locator(".card-in").click();
await shoot(1);

// 2: dragging an adviser along the line.
const box = await page.locator(".per", { hasText: "Parents" }).boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + 70);
await page.mouse.down();
await page.mouse.move(box.x + box.width / 2 + 610, box.y + 70, { steps: 12 });
await shoot(2);
await page.keyboard.press("Escape");
await page.mouse.move(box.x + box.width / 2, box.y + 70);
await page.mouse.up();

// 3: setting up a decision.
await page.getByRole("button", { name: "New decision" }).click();
await page.getByLabel("Your decision").fill("Should the clinic open on Saturdays?");
await page.getByLabel("What should they know?").fill("We are six people. Saturdays would bring about 25 patients and cost $900 in wages. Two nurses have small children.");
await page.getByRole("button", { name: "Pick five for this decision" }).click();
await page.locator(".seat", { hasText: "Nurses" }).waitFor();
await page.locator(".seat", { hasText: "Nurses" }).click();
await shoot(3);
await browser.close();
