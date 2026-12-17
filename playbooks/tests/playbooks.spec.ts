import { expect, test } from "@playwright/test";

// The tools, as an agent calls them through Lobby (the preview's stand-in serves them as window.tools[name]).
type Tools = Record<string, (input: unknown) => Promise<any>>;
const call = (page: import("@playwright/test").Page, name: string, input: unknown) =>
  page.evaluate(([n, i]) => (window as unknown as { tools: Tools }).tools[n as string](i), [name, input] as const);

test("a new library holds the starters, and an agent lists, fetches and saves playbooks", async ({ page }) => {
  await page.goto("/page.html");
  await expect(page.locator(".item")).toHaveCount(6);
  await expect(page.locator(".title")).toHaveText("Explain this project");

  const listed = await call(page, "list_playbooks", {});
  expect(listed.total).toBe(6);
  expect(listed.playbooks[0]).toMatchObject({ id: "explain-this-project", name: "Explain this project", steps: 5 });
  expect((await call(page, "list_playbooks", { query: "changelog" })).playbooks.map((p: { name: string }) => p.name)).toEqual(["Release check"]);

  // By id, by name in any case, and by a part only one name has.
  const got = await call(page, "get_playbook", { name: "release-check" });
  expect(got.playbook.steps).toHaveLength(6);
  expect(got.playbook.checklist).toContain("1. Find the current version");
  expect((await call(page, "get_playbook", { name: "TRIAGE A BUG" })).playbook.id).toBe("triage-a-bug");
  expect((await call(page, "get_playbook", { name: "security" })).playbook.name).toBe("Security pass");
  await expect(call(page, "get_playbook", { name: "nope" })).rejects.toThrow("There is no playbook by that name");

  // Saving: list marks come off, and the same name replaces it.
  const saved = await call(page, "save_playbook", { name: "Deploy", summary: "Ship to production.", steps: ["1. Run the tests", "- Tag the release", "  ", "[ ] Push the tag"] });
  expect(saved.saved.steps).toEqual(["Run the tests", "Tag the release", "Push the tag"]);
  const again = await call(page, "save_playbook", { name: "deploy", steps: ["Only this"] });
  expect(again.saved.id).toBe(saved.saved.id);
  expect((await call(page, "list_playbooks", {})).total).toBe(7);
  await expect(call(page, "save_playbook", { name: "x", steps: [" "] })).rejects.toThrow("Write at least one step.");

  // The page shows it once a tool call changed the library.
  await expect(page.locator(".item")).toHaveCount(7);
  await page.locator(".item", { hasText: "Deploy" }).click();
  await expect(page.locator(".step")).toHaveText(["Only this"]);
});

test("the person writes, edits, finds and deletes a playbook", async ({ page }) => {
  await page.goto("/page.html");
  await page.locator(".new").click();
  await page.locator("#name").fill("Write tests");
  await page.locator("#stepsField").fill("One");
  await page.locator(".save").click();
  await expect(page.locator(".problem")).toHaveText("There is already a playbook named Write tests.");
  await page.locator("#name").fill("Bump deps");
  await page.locator("#sum").fill("Keep dependencies fresh.");
  await page.locator("#stepsField").fill("1. List outdated packages\n2. Update the minor ones\n\n3. Run the tests");
  await page.locator(".save").click();
  await expect(page.locator(".title")).toHaveText("Bump deps");
  await expect(page.locator(".summary")).toHaveText("Keep dependencies fresh.");
  await expect(page.locator(".step")).toHaveText(["List outdated packages", "Update the minor ones", "Run the tests"]);

  await page.locator(".edit").click();
  await expect(page.locator("#stepsField")).toHaveValue("List outdated packages\nUpdate the minor ones\nRun the tests");
  await page.locator("#name").fill("Bump dependencies");
  await page.locator("#stepsField").press("Meta+Enter");
  await expect(page.locator(".title")).toHaveText("Bump dependencies");
  await expect(page.locator(".item")).toHaveCount(7);

  await page.locator(".search").fill("outdated");
  await expect(page.locator(".item")).toHaveText([/Bump dependencies/]);
  await page.locator(".search").fill("zzz");
  await expect(page.locator(".list-empty")).toHaveText("No playbook matches.");
  await page.locator(".search").fill("");

  await page.locator(".delete").click();
  await expect(page.locator(".delete")).toHaveText("Press again to delete");
  await page.locator(".delete").click();
  await expect(page.locator(".item")).toHaveCount(6);
  await page.locator(".restore").click();
  await expect(page.locator(".setup-status")).toHaveText("Every starter is already in your library.");
});

test("running a playbook on a project shows the answer and keeps it", async ({ page }) => {
  await page.goto("/page.html");
  await expect(page.locator(".go")).toBeDisabled();
  await expect(page.locator(".allow")).toHaveText("Show my projects");
  await page.locator(".allow").click();
  await expect(page.locator(".project option")).toHaveText(["clipdeck", "relay"]);
  expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).toEqual(["agent-read", "agent-projects"]);

  await page.locator(".item", { hasText: "Triage a bug" }).click();
  await page.locator(".project").selectOption({ label: "relay" });
  await page.locator(".go").click();
  await expect(page.locator(".item.running")).toContainText("Running on relay");
  await expect(page.locator(".history-title")).toHaveText("1 past run");
  await expect(page.locator(".run-text").first()).toContainText("Result: ready.");
  // (still open after the page reads the library again)
  await page.waitForTimeout(5500);
  await expect(page.locator(".run-text").first()).toBeVisible();

  // What the agent was given: the project, and the playbook only as data.
  const req = await page.evaluate(() => (window as unknown as { tasks: { req: { prompt: string; data: string; project: string } }[] }).tasks[0].req);
  expect(req.project).toBe("/Users/you/Projects/relay");
  expect(req.prompt).toContain("/Users/you/Projects/relay");
  expect(req.prompt).not.toContain("Restate the bug");
  expect(req.data).toContain("1. Restate the bug");
  await expect(page.locator(".item", { hasText: "Triage a bug" })).toContainText("ran just now");
});

test("a failed run says why, and Stop ends a run", async ({ page }) => {
  await page.goto("/page.html?projects&fail");
  await page.locator(".go").click();
  await expect(page.locator(".run-status.error")).toHaveText("Your Claude usage limit is reached. Try again once it resets.");
  await expect(page.locator(".run-outcome.failed")).toHaveText("Failed");

  await page.goto("/page.html?projects");
  await page.locator(".item", { hasText: "Security pass" }).click();
  await page.locator(".go").click();
  await page.locator(".stop").click();
  await expect(page.locator(".run-status")).toHaveText("Stopped.");
  await expect(page.locator(".go")).toBeEnabled();
});

test("the widget counts the playbooks and opens the page", async ({ page }) => {
  await page.setViewportSize({ width: 330, height: 160 });
  await page.goto("/widget.html");
  await expect(page.locator(".count")).toHaveText("6");
  await expect(page.locator(".sub")).toHaveText("playbooks");
  await expect(page.locator(".recent li")).toHaveCount(4);
  await page.locator(".widget").click();
  expect(await page.evaluate(() => (window as unknown as { opened?: boolean }).opened)).toBe(true);
});

// Follow-ups (ADR 0068): the run's session is kept, the person asks about the answer, and the answer joins the run.
test("after a run the person asks a follow-up on the same session, and Done closes it", async ({ page }) => {
  type T = { id: string; req: { keep?: boolean; prompt: string; followUpOf?: string } };
  const tasks = () => page.evaluate(() => (window as unknown as { tasks: T[] }).tasks);
  await page.goto("/page.html?projects");
  await expect(page.locator(".follow")).toBeHidden();
  await page.locator(".go").click();
  await expect(page.locator(".run-text").first()).toContainText("Result: ready.");
  expect((await tasks())[0].req.keep).toBe(true);

  await expect(page.locator(".follow")).toBeVisible();
  await page.locator(".ask").fill("Which file did step 2 mean?");
  await page.locator(".ask-go").click();
  await expect(page.locator(".run-text").first()).toContainText("You asked: Which file did step 2 mean?");
  await expect(page.locator(".run-text").first()).toContainText("About that: 27 characters asked, answered.");
  const [, second] = await tasks();
  expect(second.req).toMatchObject({ prompt: "Which file did step 2 mean?", followUpOf: "t0" });
  await expect(page.locator(".ask")).toHaveValue("");

  // The next follow-up goes on the latest turn; Done ends that one.
  await page.locator(".ask").fill("And step 3?");
  await page.locator(".ask").press("Control+Enter");
  await expect(page.locator(".run-text").first()).toContainText("You asked: And step 3?");
  expect((await tasks())[2].req.followUpOf).toBe("t1");
  await page.locator(".ask-end").click();
  await expect(page.locator(".follow")).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as { ended: string[] }).ended)).toEqual(["t2"]);
});

test("a follow-up on a closed session says so and offers no more", async ({ page }) => {
  await page.goto("/page.html?projects&closed");
  await page.locator(".go").click();
  await expect(page.locator(".follow")).toBeVisible();
  await page.locator(".ask").fill("Why?");
  await page.locator(".ask-go").click();
  await expect(page.locator(".run-status.error")).toHaveText("The agent's session has closed. Run the playbook again to ask about it.");
  await expect(page.locator(".follow")).toBeHidden();
});

test("a new run closes the last run's session first", async ({ page }) => {
  await page.goto("/page.html?projects");
  await page.locator(".go").click();
  await expect(page.locator(".follow")).toBeVisible();
  await page.locator(".item", { hasText: "Security pass" }).click();
  await expect(page.locator(".follow")).toBeHidden();
  await page.locator(".go").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { ended: string[] }).ended)).toEqual(["t0"]);
});
