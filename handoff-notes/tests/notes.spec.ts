import { expect, test } from "@playwright/test";

// The tools, as an agent calls them through Lobby (the preview's stand-in serves them as window.tools[name]).
type Tools = Record<string, (input: unknown) => Promise<any>>;
const call = (page: import("@playwright/test").Page, name: string, input: unknown) =>
  page.evaluate(([n, i]) => (window as unknown as { tools: Tools }).tools[n as string](i), [name, input] as const);

test("an agent leaves a note, the next one reads it from a folder inside the project, and closes it", async ({ page }) => {
  await page.goto("/page.html");
  await expect(page.locator(".empty")).toContainText("No notes yet");

  const added = await call(page, "add_note", { project: "/Users/you/Projects/shop/", text: "Checkout tests fail on a fresh database; run the seed first.", kind: "blocker", by: "Claude Code" });
  expect(added.added).toMatchObject({ project: "/Users/you/Projects/shop", kind: "blocker", by: "Claude Code" });
  expect(added.openNotesForProject).toBe(1);
  await call(page, "add_note", { project: "/Users/you/Projects/other", text: "Unrelated." });

  // A folder inside the project, and the project's name, both match it; another project does not.
  const inside = await call(page, "list_notes", { project: "/users/you/projects/shop/packages/api" });
  expect(inside.notes.map((n: { text: string }) => n.text)).toEqual(["Checkout tests fail on a fresh database; run the seed first."]);
  expect((await call(page, "list_notes", { project: "shop" })).total).toBe(1);
  const none = await call(page, "list_notes", { project: "/Users/you/Projects/nothing" });
  expect(none.total).toBe(0);
  expect(none.projectsWithOpenNotes).toEqual(expect.arrayContaining(["/Users/you/Projects/shop", "/Users/you/Projects/other"]));

  // The page shows it once a tool call changed the notes.
  await expect(page.locator(".projects")).toContainText("shop");
  await page.locator(".project", { hasText: "shop" }).click();
  await expect(page.locator(".title")).toHaveText("shop");
  await expect(page.locator(".path")).toHaveText("/Users/you/Projects/shop");
  await expect(page.locator(".open-notes .note")).toHaveCount(1);
  await expect(page.locator(".open-notes .note-kind")).toHaveText("Blocker");

  const closed = await call(page, "close_note", { id: inside.notes[0].id });
  expect(closed.note.closed).toBeTruthy();
  expect((await call(page, "list_notes", { project: "shop" })).total).toBe(0);
  expect((await call(page, "list_notes", { project: "shop", includeClosed: true })).total).toBe(1);
  await expect(page.locator(".open-notes .note")).toHaveCount(0);
  await expect(page.locator(".closed-title")).toHaveText("1 closed note");
  await expect(call(page, "close_note", { id: "nope" })).rejects.toThrow("There is no note with that id.");
});

test("the person adds, closes, reopens and deletes a note on the page", async ({ page }) => {
  await page.goto("/page.html");
  await page.locator("#project").fill("/Users/you/Projects/blog");
  await page.locator("#text").fill("Drafts live in content/drafts and are not built.");
  await page.locator(".kind").selectOption("next");
  await page.locator(".add").click();
  await expect(page.locator(".open-notes .note")).toHaveCount(1);
  await expect(page.locator(".open-notes .note-meta")).toContainText("Next step");
  await expect(page.locator(".open-notes .note-meta")).toContainText("you");
  expect((await call(page, "list_notes", { project: "blog", kind: "next" })).notes[0].by).toBe("you");

  // An empty note is refused with a reason.
  await page.locator(".add").click();
  await expect(page.locator(".problem")).toHaveText("Name the project the note is for.");

  // In a project, the field needs no project.
  await page.locator(".project", { hasText: "blog" }).click();
  await expect(page.locator(".compose-project")).toBeHidden();
  await page.locator("#text").fill("Second one.");
  await page.locator("#text").press("Control+Enter");
  await expect(page.locator(".open-notes .note")).toHaveCount(2);
  await expect(page.locator(".open-notes .note-text").first()).toHaveText("Second one.");

  await page.locator(".open-notes .note").first().getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".open-notes .note")).toHaveCount(1);
  await page.locator(".closed-title").click();
  await page.locator(".closed-notes").getByRole("button", { name: "Reopen" }).click();
  await expect(page.locator(".open-notes .note")).toHaveCount(2);
  await page.locator(".open-notes .note").first().getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".open-notes .note")).toHaveCount(1);
});

test("with the sessions switch on, notes group under Lobby's projects", async ({ page }) => {
  await page.goto("/page.html?seed&projects");
  await expect(page.locator(".project")).toHaveText([/All projects\s*3/, /clipdeck\s*2/, /storefront\s*1/, /relay/]);
  await expect(page.locator(".more-projects").first()).toBeHidden();
  await page.locator(".project", { hasText: "clipdeck" }).click();
  await expect(page.locator(".open-notes .note")).toHaveCount(2);
  await expect(page.locator(".open-notes .note-text").first()).toContainText("sync test");
});

test("the asks for the switches go through Lobby's dialog", async ({ page }) => {
  await page.goto("/page.html");
  await page.locator(".share").click();
  await expect(page.locator(".setup-status")).toContainText("can now use add_note");
  await page.locator(".show-projects").click();
  await expect(page.locator(".show-projects")).toBeHidden();
  await expect(page.locator(".project", { hasText: "relay" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).toEqual(["outside-tools", "sessions"]);
});

test("the widget counts open notes, names blockers first, and opens the page", async ({ page }) => {
  await page.setViewportSize({ width: 150, height: 150 });
  await page.goto("/widget.html?seed");
  await expect(page.locator(".count")).toHaveText("3");
  await expect(page.locator(".sub")).toHaveText("1 blocker");
  await expect(page.locator(".latest")).toBeHidden();
  await page.setViewportSize({ width: 314, height: 150 });
  await expect(page.locator(".latest-project")).toHaveText("clipdeck");
  await expect(page.locator(".latest-text")).toContainText("sync test");
  await page.locator(".widget").click();
  expect(await page.evaluate(() => (window as unknown as { opened?: boolean }).opened)).toBe(true);
  // The widget serves the tools too, while the page is closed.
  await call(page, "add_note", { project: "relay", text: "x", kind: "next" });
  await expect(page.locator(".count")).toHaveText("4");
});

test("a change on the page reaches the widget at once as an event, and other microapps hear it too", async ({ context }) => {
  const page = await context.newPage(), widget = await context.newPage();
  await page.goto("/page.html");
  await widget.setViewportSize({ width: 314, height: 150 });
  await widget.goto("/widget.html");
  await expect(widget.locator(".count")).toHaveText("0");

  await page.locator("#project").fill("/Users/you/Projects/blog");
  await page.locator("#text").fill("The feed is built at deploy time.");
  await page.locator(".add").click();
  // The widget no longer reads every 15 s once events are there: this comes from the event.
  await expect(widget.locator(".count")).toHaveText("1", { timeout: 3_000 });
  await expect(widget.locator(".latest-text")).toHaveText("The feed is built at deploy time.");

  await page.locator(".open-notes .note").first().getByRole("button", { name: "Close" }).click();
  await expect(widget.locator(".count")).toHaveText("0", { timeout: 3_000 });

  // An agent's note through the widget's tool reaches the page the same way.
  await call(widget, "add_note", { project: "/Users/you/Projects/blog", text: "Next: cache the feed.", kind: "next", by: "Codex" });
  await expect(page.locator(".open-notes .note-text")).toHaveText(["Next: cache the feed."], { timeout: 3_000 });

  const published = await page.evaluate(() => (window as unknown as { published: { event: string; data: any }[] }).published);
  expect(published.map((p) => p.event)).toEqual(["note-added", "note-changed"]);
  expect(published[0].data).toMatchObject({ project: "/Users/you/Projects/blog", projectName: "blog", kind: "note", text: "The feed is built at deploy time.", by: "you" });
  expect(published[1].data).toMatchObject({ change: "closed" });
  expect(published[1].data.ids).toEqual([published[0].data.id]);
  const fromWidget = await widget.evaluate(() => (window as unknown as { published: { event: string; data: any }[] }).published);
  expect(fromWidget).toEqual([expect.objectContaining({ event: "note-added", data: expect.objectContaining({ by: "Codex", kind: "next" }) })]);
});
