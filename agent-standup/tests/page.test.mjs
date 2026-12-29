// End-to-end check of the page and the widget against the preview's stand-in for Lobby (dev/preview.mjs).
// Run `npm run e2e`. It needs Playwright with Chromium on the machine. SHOTS=<folder> also saves pictures.
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const here = path.dirname(new URL(import.meta.url).pathname);
const port = 4391;
const server = spawn(process.execPath, [path.join(here, "../dev/preview.mjs"), String(port)], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((r) => server.stdout.once("data", r));
const base = `http://localhost:${port}`;
const shots = process.env.SHOTS;
const browser = await chromium.launch();
let failed = 0;
async function test(name, fn) {
  const page = await browser.newPage({ viewport: { width: 900, height: 1000 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await fn(page);
    assert.deepEqual(errors, []);
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.log(`not ok ${name}\n  ${e.message.split("\n").join("\n  ")}`);
  }
  await page.close();
}

await test("page groups today's sessions by project, latest first", async (page) => {
  await page.goto(`${base}/page.html`);
  await page.waitForSelector(".project");
  assert.deepEqual(await page.locator(".project h2").allTextContents(), ["clipdeck", "weather-api", "scratch"]);
  assert.equal(await page.locator(".totals .total").textContent(), "6 sessions in 3 projects");
  assert.equal(await page.locator(".project").first().locator(".counts").textContent(), "1 waiting, 1 running, 1 finished");
  assert.equal(await page.locator(".project").nth(2).locator("button").isDisabled(), true);
  const text = await page.locator(".text").inputValue();
  assert.match(text, /^Agent standup, /);
  assert.match(text, /clipdeck \(3 sessions: 1 waiting, 1 running, 1 finished\)/);
  assert.match(text, /- Grok Build session \(finished, [^)]+\)/);
  assert.doesNotMatch(text, /Yesterday/);
  if (shots) await page.screenshot({ path: path.join(shots, "page.png"), fullPage: true });
});

await test("summarize runs a read-only task on the project and keeps the answer", async (page) => {
  await page.goto(`${base}/page.html`);
  await page.locator(".project").first().getByRole("button", { name: "Summarize" }).click();
  await page.waitForSelector(".project .working");
  await page.waitForSelector(".project .points li");
  await page.waitForFunction(() => document.querySelectorAll(".project")[0].querySelectorAll(".points li").length === 3 && !document.querySelector(".working"));
  const req = await page.evaluate(() => window.ran[0]);
  assert.equal(req.project, "/Users/you/Projects/clipdeck");
  assert.equal(req.mode, undefined);
  assert.match(req.prompt, /\.git\/logs\/HEAD/);
  assert.match(req.data, /Add pinning to the history list/);
  assert.doesNotMatch(req.prompt, /Add pinning/);
  const text = await page.locator(".text").inputValue();
  assert.match(text, /- Added pinned items to the history list/);
  assert.match(text, /- Waiting on you: Add pinning to the history list/);
  assert.doesNotMatch(text, /Reading the git log/);
  assert.equal(await page.locator(".project").first().getByRole("button", { name: "Summarize again" }).count(), 1);
  if (shots) await page.screenshot({ path: path.join(shots, "page-summary.png"), fullPage: true });
});

await test("an answer whose messages have no number still counts", async (page) => {
  await page.goto(`${base}/page.html?nonumbers`);
  const first = page.locator(".project").first();
  await first.getByRole("button", { name: "Summarize" }).click();
  await first.locator(".rewrite-field").waitFor();
  assert.match(await page.locator(".text").inputValue(), /- Added pinned items to the history list/);
  assert.equal(await first.locator(".error").count(), 0);
  await first.locator(".rewrite-field").fill("Make it one line");
  await first.getByRole("button", { name: "Rewrite" }).click();
  await page.waitForFunction(() => document.querySelector(".project .points")?.textContent === "Pinned items, sync retries and picker tests.");
});

await test("every agent has its name, and a Windows folder is found in its project", async (page) => {
  await page.goto(`${base}/page.html?agents`);
  await page.waitForSelector(".project");
  assert.deepEqual(await page.locator(".project h2").allTextContents(), ["shop"]);
  assert.deepEqual(await page.locator(".session .harness").allTextContents(), ["Claude Code", "Codex", "Grok Build", "OpenCode", "Antigravity", "made-up-agent"]);
  assert.match(await page.locator(".text").inputValue(), /- OpenCode session \(running, /);
});

await test("after a summary the same agent rewrites it as the person asks; a new summary closes the old session", async (page) => {
  await page.goto(`${base}/page.html`);
  const first = page.locator(".project").first();
  await first.getByRole("button", { name: "Summarize" }).click();
  await first.locator(".rewrite-field").waitFor();
  assert.equal(await page.evaluate(() => window.ran[0].keep), true);
  await first.locator(".rewrite-field").fill("Make it one line");
  await first.getByRole("button", { name: "Rewrite" }).click();
  await page.waitForFunction(() => document.querySelector(".project .points")?.textContent === "Pinned items, sync retries and picker tests." && !document.querySelector(".working"));
  const req = await page.evaluate(() => window.ran[1]);
  assert.equal(req.followUpOf, "t1");
  assert.match(req.prompt, /The person asks: Make it one line$/);
  assert.match(await page.locator(".text").inputValue(), /- Pinned items, sync retries and picker tests\./);
  assert.equal(await first.locator(".rewrite-field").inputValue(), "");
  // Summarizing another project closes the first one's session once the new summary is in.
  await page.locator(".project").nth(1).getByRole("button", { name: "Summarize" }).click();
  await page.locator(".project").nth(1).locator(".rewrite-field").waitFor();
  assert.deepEqual(await page.evaluate(() => window.ended), ["t2"]);
  assert.equal(await first.locator(".rewrite-field").count(), 0);
  if (shots) await page.screenshot({ path: path.join(shots, "page-rewrite.png"), fullPage: true });
});

await test("a rewrite on a closed session says so and keeps the summary", async (page) => {
  await page.goto(`${base}/page.html?closed`);
  const first = page.locator(".project").first();
  await first.getByRole("button", { name: "Summarize" }).click();
  await first.locator(".rewrite-field").fill("Shorter");
  await first.locator(".rewrite-field").press("Enter");
  await first.locator(".error").waitFor();
  assert.equal(await first.locator(".error").textContent(), "The agent's session has closed. Summarize again to change it.");
  assert.equal(await first.locator(".points li").count(), 3);
  assert.equal(await first.locator(".rewrite-field").count(), 0);
});

await test("copy summary copies or selects the text", async (page) => {
  await page.goto(`${base}/page.html`);
  await page.waitForSelector(".project");
  await page.getByRole("button", { name: "Copy summary" }).click();
  await page.waitForFunction(() => document.querySelector(".copied").textContent !== "");
  assert.match(await page.locator(".copied").textContent(), /Copied|Selected/);
});

await test("a failed task shows Lobby's reason", async (page) => {
  await page.goto(`${base}/page.html?fail`);
  await page.locator(".project").first().getByRole("button", { name: "Summarize" }).click();
  await page.waitForSelector(".project .error");
  assert.equal(await page.locator(".project .error").textContent(), "Your Claude usage limit is reached. Try again once it resets.");
});

await test("agent tasks switched off offer Allow", async (page) => {
  await page.goto(`${base}/page.html?agentoff`);
  await page.locator(".project").first().getByRole("button", { name: "Summarize" }).click();
  await page.waitForSelector(".project .error");
  assert.equal(await page.locator(".project .summary").getByRole("button", { name: "Allow" }).count(), 1);
});

await test("without the sessions permission the page asks for it", async (page) => {
  await page.goto(`${base}/page.html?off`);
  await page.waitForFunction(() => document.body.classList.contains("off"));
  assert.equal(await page.locator(".allow-sessions").isVisible(), true);
  assert.equal(await page.locator(".paste").isVisible(), false);
});

await test("no sessions today says so", async (page) => {
  await page.goto(`${base}/page.html?none`);
  await page.waitForFunction(() => document.body.classList.contains("empty"));
  assert.equal(await page.locator(".empty-note").isVisible(), true);
  assert.match(await page.locator(".text").inputValue(), /No agent sessions today\./);
});

await test("the tool gives back today's standup", async (page) => {
  await page.goto(`${base}/page.html`);
  const out = await page.evaluate(() => window.callTool("today"));
  assert.match(out.text, /weather-api \(2 sessions: 1 idle, 1 finished\)/);
});

for (const [size, w, h] of [["small", 150, 150], ["medium", 314, 150]]) {
  await test(`widget at ${size} counts today's sessions by status`, async (page) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`${base}/widget.html`);
    await page.waitForFunction(() => document.querySelector(".total").textContent !== "");
    assert.equal(await page.locator(".total").textContent(), "6");
    assert.deepEqual(await page.locator(".row .n").allTextContents(), ["1", "1", "1", "3"]);
    const over = await page.evaluate(() => [...document.querySelectorAll(".widget *")].some((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5; }));
    assert.equal(over, false, "something spills out of the widget");
    if (shots) await page.screenshot({ path: path.join(shots, `widget-${size}.png`) });
    const out = await page.evaluate(() => window.callTool("today"));
    assert.match(out.text, /clipdeck/);
  });
}

await test("widget without the permission offers Allow", async (page) => {
  await page.setViewportSize({ width: 150, height: 150 });
  await page.goto(`${base}/widget.html?off`);
  await page.waitForFunction(() => document.body.classList.contains("off"));
  assert.equal(await page.locator(".allow").isVisible(), true);
  if (shots) await page.screenshot({ path: path.join(shots, "widget-off.png") });
});

await browser.close();
server.kill();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
