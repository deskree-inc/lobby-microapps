// What the person does in the apps that read git or gh, against the made-up world in fixture.mjs. Each takes the
// app's page, `check(name, ok, detail)`, `reopen()` (closes the app, opens it again and gives the new page), and the world.
import { LAB } from "../what-if-lab/dev/decisions.mjs";
import { state as flood } from "../evidence-board/dev/flood.mjs";
import { raise, state as talks } from "../rehearsal/dev/talks.mjs";
import { state as school } from "../round-table/dev/school.mjs";

const within = (page, fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout });

/**
 * An app carries no demo data, so it opens with none of its own. Then the made-up data its tests use (in its dev/) goes
 * into the state, as if the person had made it, and the app opens again on that. Gives the new page.
 */
const fill = async ({ page, check, reopen }, keys, state) => {
  const kept = await page.evaluate(() => window.lobby.state.keys());
  check("it opens with nothing made up", !kept.some((k) => keys.test(k)), kept.join(", "));
  await page.evaluate(async (s) => { for (const [k, v] of Object.entries(s)) await window.lobby.state.set(k, v); }, state);
  return reopen();
};

// The agents Lobby connects beside Claude Code, as the apps name them.
const OTHERS = ["Codex", "Grok Build", "OpenCode", "Antigravity"];

export const SCENARIOS = {
  // The repository's remote says the name GitHub has since changed: the radar has to follow it, not show nothing.
  "pr-radar": async ({ page, check, NOW }) => {
    await page.click(".watch-all");
    await within(page, () => document.querySelector('.tile[data-filter="all"] .n')?.textContent === "2").then(
      () => check("a repository renamed on GitHub still lists its pull requests", true),
      async () => check("a repository renamed on GitHub still lists its pull requests", false, `all open: ${await page.textContent('.tile[data-filter="all"] .n')}; ${(await page.textContent(".empty").catch(() => "")).trim()}`));
    const sub = await page.locator(".project", { hasText: "shop" }).locator(".project-sub").textContent().catch(() => "");
    check("it keeps the name GitHub gives now", sub === NOW, sub);
    check("the person's own failing pull request is counted", (await page.textContent('.tile[data-filter="failing"] .n').catch(() => "")) === "1");
  },
  // These three have tests of their own in a real Lobby (tests/lobby in each, with a stand-in agent, and two Lobbys and
  // the relay for Review swap). Here: they open empty, and offer the project to read.
  "whats-this": async ({ page, check }) => {
    check("it opens with nothing made up", (await page.evaluate(() => window.lobby.state.keys())).length === 0);
    check("a project can be read", await page.getByRole("button", { name: "Read this project" }).waitFor({ timeout: 15000 }).then(() => true, () => false));
  },
  "which-login": async ({ page, check }) => {
    check("it opens with nothing made up", (await page.evaluate(() => window.lobby.state.keys())).length === 0);
    check("a project can be read", await page.getByRole("button", { name: "Read this project" }).waitFor({ timeout: 15000 }).then(() => true, () => false));
  },
  "review-swap": async ({ page, check }) => {
    check("it opens with nothing made up", (await page.evaluate(() => window.lobby.state.keys())).length === 0);
    check("a room can be opened", await page.getByRole("button", { name: "Open a room" }).isVisible());
  },
  // Opens on a git repository, builds it from the real git, and draws.
  "code-city": async ({ page, check }) => {
    await page.waitForSelector(".project option", { state: "attached" });
    const start = await page.evaluate(() => document.querySelector(".project").selectedOptions[0]?.textContent);
    check("opens on a git repository, not a folder outside git", start === "shop", start);
    await page.click(".build");
    await within(page, () => /buildings\.?$/.test(document.querySelector(".status")?.textContent ?? "") || document.querySelector(".status.problem")).catch(() => undefined);
    const status = await page.textContent(".status");
    check("Build city reads the project with git", /^4 buildings/.test(status), status);
    check("the city is drawn", (await page.textContent(".facts").catch(() => "")).startsWith("4 files"));
  },
  // Sessions in the fixture: one in the repository, one in a folder that is not one.
  "change-replay": async ({ page, check }) => {
    await page.waitForSelector(".session");
    await page.locator(".session", { hasText: "Add the shop pages" }).click();
    await within(page, () => document.querySelectorAll(".ev.commit").length >= 3).then(
      () => check("a session's commits are read with git and listed", true),
      async () => check("a session's commits are read with git and listed", false, (await page.locator(".notice, .main").first().innerText().catch(() => "")).slice(0, 200)));
    await page.locator(".session", { hasText: "Write the notes" }).click();
    await within(page, () => { const t = [...document.querySelectorAll(".session")].find((e) => e.textContent.includes("Write the notes"))?.querySelector(".session-changes")?.textContent; return t && t !== "Reading…"; }, null, 15000).catch(() => undefined);
    const other = await page.locator(".session", { hasText: "Write the notes" }).locator(".session-changes").textContent().catch(() => "");
    check("a session in a folder outside git says why it has no commits", /not in a git repository|isn't in a git repository/i.test(other) || /outside git/i.test(other), other);
  },
  // A run that finished (Lobby has no working session of its own here): its folder's remote read with git, and the pull
  // request its branch went into found with gh.
  "pit-crew": async ({ page, check, reopen, world }) => {
    const now = Date.now();
    const run = { id: "a#1", key: "claude-code:aaaa", title: "Fix the tax line", cwd: world.repo, harness: "claude-code", start: now - 40 * 60_000, known: true, end: now - 10 * 60_000, pit: null, pits: 0, pitMs: 0, branch: "tax-line" };
    await page.evaluate((r) => window.lobby.state.set("book", { v: 1, runs: {}, done: [r], pits: [] }), run);
    page = await reopen();
    await page.locator(".look-pr").click();
    await within(page, () => /#7/.test(document.body.innerText)).then(() => check("the pull request is found with git and gh", true),
      async () => check("the pull request is found with git and gh", false, (await page.locator("body").innerText()).slice(0, 400)));
  },
  "review-roulette": async ({ page, check }) => {
    await page.locator(".shuffle").click();
    await within(page, () => /[1-9]\d* hunks? left/.test(document.querySelector(".deck-info")?.textContent ?? "")).catch(() => undefined);
    const deck = await page.textContent(".deck-info");
    check("the deck is made of what git says the agents changed", /[1-9]\d* hunks? left/.test(deck), deck);
    const named = (await page.locator("body").innerText()).includes("\\");
    check("no folder is named by its whole path", !named);
  },
  "lost-in-the-city": async ({ page, check }) => {
    await page.waitForSelector(".read:not([disabled])");
    await page.evaluate(() => { const s = document.querySelector("select"); const o = [...s.options].find((x) => x.textContent.startsWith("shop")); s.value = o.value; s.dispatchEvent(new Event("change", { bubbles: true })); });
    await page.locator(".read").click();
    await within(page, () => /\d+ files?/.test(document.querySelector(".city-meta")?.textContent ?? "")).catch(() => undefined);
    const meta = await page.textContent(".city-meta");
    check("the city is read with git", /^4 files/.test(meta ?? ""), meta);
  },
  "agent-standup": async ({ page, check }) => {
    check("lists today's sessions from Lobby", (await page.evaluate(() => document.body.innerText)).includes("Add the shop pages"));
    const agents = await page.locator(".session .harness").allTextContents();
    check("each agent's session has its name", OTHERS.every((n) => agents.includes(n)), agents.join(", "));
  },
  // A session of each agent takes a desk: Codex's and OpenCode's too, though their last turn has ended.
  "control-room": async ({ page, check }) => {
    await page.waitForSelector(".item").catch(() => undefined);
    const rows = await page.locator(".item-sub").allTextContents();
    check("each agent's session is in the list by name", OTHERS.every((n) => rows.some((r) => r.includes(n))), rows.join(" | "));
    check("each has a desk, or the page says it can't draw", (await page.locator(".label").count()) === 4 || (await page.locator(".gate-title").textContent()) === "The room cannot be drawn", String(await page.locator(".label").count()));
  },
  "architecture-map": async ({ page, check }) => {
    await page.locator(".filter .c-selector").click();
    const names = await page.locator(".filter .mi .name").allTextContents();
    check("projects can be narrowed to each agent", OTHERS.every((n) => names.includes(n)), names.join(", "));
  },
  // No agent is started: only the setup is looked at, and a saved try is gone back to.
  rehearsal: async ({ page, reopen, check }) => {
    check("it starts with nobody on stage", await page.getByRole("button", { name: "Set up a conversation" }).isVisible());
    page = await fill({ page, check, reopen }, /^scene\./, talks(raise()));
    await within(page, () => document.querySelector("#say")?.textContent).catch(() => undefined);
    check("a rehearsal comes back with every try on the path", (await page.locator("#tree g[role=button]").count()) === 4);
    await page.locator("#tree g[role=button]").first().click();
    await within(page, () => document.querySelectorAll("#tree g[role=button]").length === 4).catch(() => undefined);
    check("going back a moment offers its lines again", (await page.locator("#opts button").count()) === 3);
  },
  // Asks for a decision first. A surprise thrown in moves the odds, and the change is kept in the real state.
  "what-if-lab": async ({ page, reopen, check, sleep }) => {
    check("it asks what you are deciding", await page.getByRole("heading", { name: "What are you deciding?" }).isVisible());
    page = await fill({ page, check, reopen }, /^d:/, { last: "cafe", "d:cafe": LAB["d:cafe"] });
    await page.waitForSelector(".surprises .chip");
    await sleep(1500);
    const odds = async () => { await sleep(700); return Number(await page.textContent(".number")); };
    const before = await odds();
    await page.locator(".surprises .chip").first().click();
    const after = await odds();
    check("a surprise lowers the odds", after < before, `${before} to ${after}`);
    check("the surprise is a flag on the chart", (await page.locator(".flag").count()) === 1);
    const saved = await page.evaluate(async () => (await window.lobby.state.get("d:cafe"))?.now?.on?.length);
    check("the decision is kept", saved === 1, String(saved));
  },
  // Asks for a decision first. A saved table comes back with its five advisers.
  "round-table": async ({ page, reopen, check }) => {
    check("it asks what you are deciding", await page.getByRole("heading", { name: "What are you deciding?" }).isVisible());
    page = await fill({ page, check, reopen }, /^(current|t\.)/, school());
    await page.waitForSelector(".per").catch(() => undefined);
    check("a table comes back with its five advisers", (await page.locator(".per").count()) === 5);
  },
  // Opens on a blank wall, and reads a PDF, a Word and an Excel file inside the page, under Lobby's own policy and sandbox.
  "evidence-board": async ({ page, reopen, check }) => {
    check("it opens on a blank wall that says what to give it", (await page.locator("#first").isVisible()) && (await page.locator(".fact").count()) === 0);
    await page.click("#first");
    const docs = new URL("../evidence-board/dev/sample-folder/", import.meta.url).pathname;
    await page.setInputFiles("#pick", ["Lease.pdf", "Plumber's report.docx", "Supplier invoices.xlsx"].map((f) => docs + f));
    await within(page, () => !document.querySelector("#addGo").disabled, null, 15000).catch(() => undefined);
    const read = await page.locator("#files li").allInnerTexts();
    check("PDF, Word and Excel files are read in the page", read.length === 3 && read.every((t) => /words/.test(t)), read.join("; "));
    await page.click("#addNo");
    page = await fill({ page, check, reopen }, /^(board\.|text\.)/, flood());
    await page.waitForSelector(".fact").catch(() => undefined);
    check("a board comes back with its disagreements", (await page.locator(".fact").count()) === 8 && (await page.locator(".tag.red").count()) === 3);
    await page.locator(".tag.red").first().click();
    check("a red label compares the two quotes", (await page.locator("#compare[open] mark").count()) === 2);
    await page.click("#compareNo");
  },
  // Asks for notes first. A set the person has is asked, marked and kept, with no agent.
  "quiz-my-notes": async ({ page, reopen, check }) => {
    check("it asks for your notes", await page.getByRole("button", { name: "Choose your notes" }).isVisible());
    const q = (id, text, right) => ({ id, q: text, right, wrong: ["Red", "Blue", "Green"], why: "", quote: "the line it rests on", around: ["Here is ", "."], from: "Notes.md", step: null, due: null, misses: 0, seen: 0 });
    page = await fill({ page, check, reopen }, /^set\./, { "set.a": { id: "a", name: "Notes", color: 0, made: 1, files: [], doubts: [], qs: [q("1", "First?", "Right one"), q("2", "Second?", "Right two")] } });
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await page.locator(".opt", { hasText: "Right" }).click();
    await page.waitForSelector(".after").catch(() => undefined);
    check("an answer shows the line of the notes behind it", (await page.locator(".passage mark").count()) === 1);
    await page.keyboard.press("ArrowRight");
    await page.locator(".opt", { hasText: "Right" }).click();
    await page.waitForSelector(".after").catch(() => undefined);
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => /right/.test(document.querySelector("h1")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => undefined);
    const end = await page.textContent("h1").catch(() => "");
    check("the round ends with a score", /of 2 right/.test(end), end);
    check("the answers are kept", (await page.evaluate(async () => (await window.lobby.state.get("set.a")).qs.every((x) => x.seen === 1))));
  },
  // It opens empty. What it does with a folder is in its own tests (npm run e2e:lobby there).
  "my-unpaid-invoices": async ({ page, check }) => {
    check("it asks for the invoices folder", (await page.getByRole("button", { name: "Choose your invoices folder" }).count()) === 1);
    await page.getByRole("button", { name: "Enter one by hand" }).click();
    for (const [label, value] of [["Customer", "Lantern Theatre"], ["Still owed", "1950.00"], ["Currency", "EUR"], ["Due", "2026-01-31"]]) await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByRole("button", { name: "Add it" }).click();
    await page.waitForSelector(".sum").catch(() => undefined);
    check("an invoice entered by hand is overdue, and kept", /1,950\.00/.test((await page.locator(".sum").allInnerTexts()).join()) && (await page.evaluate(() => window.lobby.state.keys())).filter((k) => k.startsWith("inv.")).length === 1);
  },
};
