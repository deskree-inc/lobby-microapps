// What the person does in the apps that read git or gh, against the made-up world in fixture.mjs. Each takes the
// app's page, `check(name, ok, detail)`, and the world.
const within = (page, fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout });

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
  "agent-standup": async ({ page, check }) => {
    check("lists today's sessions from Lobby", (await page.evaluate(() => document.body.innerText)).includes("Add the shop pages"));
  },
  // The example's own lines have prepared answers, so no agent is started.
  rehearsal: async ({ page, check }) => {
    await page.locator("#opts button").first().click();
    await within(page, () => /Twelve is a lot/.test(document.querySelector("#say")?.textContent ?? "")).then(() => check("the example answers a line", true), () => check("the example answers a line", false));
    check("the new moment is on the path", (await page.locator("#tree g[role=button]").count()) === 5);
  },
  // Opens on an example; a surprise thrown in moves the odds, and the decision is kept in the real state.
  "what-if-lab": async ({ page, check, sleep }) => {
    await page.waitForSelector(".surprises .chip");
    await sleep(1500);
    const odds = async () => { await sleep(700); return Number(await page.textContent(".number")); };
    const before = await odds();
    await page.locator(".surprises .chip").first().click();
    const after = await odds();
    check("a surprise lowers the odds", after < before, `${before} to ${after}`);
    check("the surprise is a flag on the chart", (await page.locator(".flag").count()) === 1);
    const saved = await page.evaluate(async () => (await window.lobby.state.get("d:example-cafe"))?.now?.on?.length);
    check("the decision is kept", saved === 1, String(saved));
  },
  // Opens on its sample, and reads a PDF, a Word and an Excel file inside the page, under Lobby's own policy and sandbox.
  "evidence-board": async ({ page, check }) => {
    await page.waitForSelector(".fact");
    check("opens on the made-up case, with its disagreements", (await page.locator(".fact").count()) === 8 && (await page.locator(".tag.red").count()) === 3);
    await page.locator(".tag.red").first().click();
    check("a red label compares the two quotes", (await page.locator("#compare[open] mark").count()) === 2);
    await page.click("#compareNo");
    await page.click("#new");
    const docs = new URL("../evidence-board/dev/sample-folder/", import.meta.url).pathname;
    await page.setInputFiles("#pick", ["Lease.pdf", "Plumber's report.docx", "Supplier invoices.xlsx"].map((f) => docs + f));
    await within(page, () => !document.querySelector("#addGo").disabled, null, 15000).catch(() => undefined);
    const read = await page.locator("#files li").allInnerTexts();
    check("PDF, Word and Excel files are read in the page", read.length === 3 && read.every((t) => /words/.test(t)), read.join("; "));
    await page.click("#addNo");
  },
  // The example needs no notes and no agent, and is never saved.
  "quiz-my-notes": async ({ page, check }) => {
    await page.getByRole("button", { name: "Try the example" }).click();
    await page.keyboard.press("a");
    await page.waitForSelector(".after").catch(() => undefined);
    check("an answer shows the line of the notes behind it", (await page.locator(".passage mark").count()) === 1);
    for (let i = 0; i < 200 && (await page.locator(".round").count()); i++) { await page.keyboard.press("ArrowRight"); await page.keyboard.press("a"); }
    const end = await page.textContent("h1").catch(() => "");
    check("the round ends with a score", /of 4 right/.test(end), end);
    check("the example is not saved", (await page.evaluate(() => window.lobby.state.keys())).every((k) => !k.startsWith("set.")));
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
