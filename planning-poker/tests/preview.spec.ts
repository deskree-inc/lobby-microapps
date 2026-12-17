import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";

// The page in a plain browser, through dev/preview.mjs: dist/ with a stand-in for window.lobby that runs dist/host.js
// beside the page and four made-up people who vote. Lobby itself runs only on macOS, and its shared sessions need a
// relay, so this is where a whole round is played. CHROMIUM names another browser to launch.
const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = 4391;
const base = `http://localhost:${PORT}/page.html`;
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
  page = await browser.newPage();
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
});
test.afterEach(async () => {
  expect(errors).toEqual([]);
  await page.close();
});

const faces = () => page.locator(".seat .face");

test("the host names the story, everyone votes in secret, the host reveals and settles", async () => {
  await page.goto(base);
  await page.getByLabel("Story").fill("Export invoices as CSV");
  await page.getByLabel("Story").press("Enter");
  await expect(page.locator(".seat")).toHaveCount(5);
  await page.getByRole("group", { name: "Your card" }).getByRole("button", { name: "5", exact: true }).click();
  await expect(page.getByRole("button", { name: "5", exact: true }).first()).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".tally")).toHaveText("Everyone has voted.", { timeout: 10_000 });
  // Face down: nobody's card shows before the reveal.
  await expect(faces()).toHaveText(["", "", "", "", ""]);

  await page.getByRole("button", { name: "Reveal cards" }).click();
  await expect(faces()).toHaveText(["5", "5", "5", "8", "5"]);
  await expect(page.locator(".face.is-edge")).toHaveText(["8"]);
  await expect(page.locator(".estimate")).toHaveText("5");
  await expect(page.locator(".facts")).toContainText("Votes run from 5 to 8. Average 5.6.");
  // The hand is put away until the next round.
  await expect(page.locator(".hand .card").first()).toBeDisabled();

  await page.getByRole("group", { name: "Settle the estimate" }).getByRole("button", { name: "8" }).click();
  await expect(page.locator(".estimate")).toHaveText("8");
  await page.getByRole("button", { name: "Save and next story" }).click();
  await expect(page.getByLabel("Story")).toHaveValue("");
  await expect(page.locator(".past-item")).toHaveCount(1);
  await expect(page.locator(".past-story")).toHaveText("Export invoices as CSV");
  await expect(page.locator(".past-estimate")).toHaveText("8");
  await expect(page.locator(".hand .card").first()).toBeEnabled();
});

test("vote again keeps the story and clears the cards; a second click takes a vote back", async () => {
  await page.goto(base);
  await page.getByLabel("Story").fill("Billing");
  await page.getByLabel("Story").blur();
  const hand = page.getByRole("group", { name: "Your card" });
  await hand.getByRole("button", { name: "3", exact: true }).click();
  await hand.getByRole("button", { name: "3", exact: true }).click();
  await expect(hand.getByRole("button", { name: "3", exact: true })).toHaveAttribute("aria-pressed", "false");
  await hand.getByRole("button", { name: "13" }).click();
  await expect(page.locator(".tally")).toHaveText("Everyone has voted.", { timeout: 10_000 });
  await page.getByRole("button", { name: "Reveal cards" }).click();
  await page.getByRole("button", { name: "Vote again" }).click();
  await expect(page.getByLabel("Story")).toHaveValue("Billing");
  await expect(page.locator(".past-item")).toHaveCount(0);
  await expect(hand.getByRole("button", { name: "13" })).toHaveAttribute("aria-pressed", "false");
});

test("the deck can change; sitting out takes this person out of the count", async () => {
  await page.goto(base);
  await page.getByLabel("Deck").selectOption("tshirt");
  await expect(page.locator(".hand .card")).toHaveText(["XS", "S", "M", "L", "XL", "?", "☕"]);
  await page.getByRole("button", { name: "Sit this one out" }).click();
  await expect(page.getByRole("button", { name: "Join the vote" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".hand .card").first()).toBeDisabled();
  await expect(page.locator(".tally")).toHaveText("Everyone has voted.", { timeout: 10_000 });
  await page.getByRole("button", { name: "Reveal cards" }).click();
  await expect(page.locator(".estimate")).toHaveText("M");
});

test("a guest reads the story and votes, but has none of the host's controls", async () => {
  await page.goto(`${base}?as=guest`);
  await expect(page.locator(".story-text")).toHaveText("Export invoices as CSV");
  await expect(page.getByLabel("Story")).toBeHidden();
  for (const name of ["Reveal cards", "Next story", "Copy invitation"]) await expect(page.getByRole("button", { name })).toBeHidden();
  await expect(page.getByRole("button", { name: "Leave" })).toBeVisible();
  await page.getByRole("group", { name: "Your card" }).getByRole("button", { name: "8", exact: true }).click();
  // The made-up host reveals once everyone has voted.
  await expect(page.locator(".result")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("group", { name: "Settle the estimate" })).toBeHidden();
});

test("out of a session: the two ways in, and the estimates kept on this Mac", async () => {
  await page.goto(`${base}?as=none`);
  await expect(page.getByRole("heading", { name: "Estimate together" })).toBeVisible();
  await expect(page.locator(".past-estimate")).toHaveText(["5", "13"]);
  await page.getByRole("button", { name: "Host a session" }).click();
  await expect(page.locator(".problem")).toHaveText("Set a relay in settings first.");
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator(".past-item")).toHaveCount(0);
});
