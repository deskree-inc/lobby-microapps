import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REPO = path.join(os.tmpdir(), "code-city-e2e");
const status = (page: Page) => page.locator(".status");

test("the person allows it, builds a city from git, looks around, and the tool and widget see it", async ({ page }) => {
  await page.goto("/page.html?noperm");
  await expect(page.locator(".empty-text")).toContainText("Allow it to see your projects");
  await page.locator(".allow").click();
  await expect(page.locator(".project option")).toHaveText(["code-city-e2e"]);
  await expect(page.locator(".empty-text")).toContainText("Build city reads this project with git");

  await page.locator(".build").click();
  await expect(status(page)).toHaveText("6 buildings.");
  const ran = await page.evaluate(() => (window as any).ran as { argv: string[]; purpose: string }[]);
  expect(ran.map((r) => r.argv[0])).toEqual(["/usr/bin/git", "/usr/bin/git"]);
  expect(ran.every((r) => r.purpose.length > 0 && r.purpose.length <= 120)).toBe(true);
  await expect(page.locator(".name")).toHaveText("code-city-e2e");
  await expect(page.locator(".facts")).toContainText("6 files");
  await expect(page.locator(".hot .hot-item").first()).toContainText("src/ui/app.tsx");
  await expect(page.locator(".legend")).toContainText("TypeScript");

  // a busiest file flies there and shows the building
  await page.locator(".hot .hot-item").first().click();
  await expect(page.locator(".picked-path")).toHaveText("src/ui/app.tsx");
  await expect(page.locator(".picked-meta")).toContainText("2 commits in 30 days");
  await page.locator(".reveal").click();
  expect(await page.evaluate(() => (window as any).shownFolder)).toBe(`${REPO}/src/ui`);

  const tool = await page.evaluate(() => (window as any).tools.list_hotspots({}));
  expect(tool.project).toBe("code-city-e2e");
  expect(tool.mostChanged[0]).toMatchObject({ path: "src/ui/app.tsx", commits: 2 });
  expect(tool.largest[0].path).toBe("src/ui/app.tsx");

  // drawn again from what was kept, without asking git
  await page.goto("/page.html");
  await expect(page.locator(".name")).toHaveText("code-city-e2e");
  await expect(status(page)).toContainText("Build city again");
  expect(await page.evaluate(() => (window as any).ran.length)).toBe(0);

  const state = await page.evaluate(() => JSON.stringify({ ...sessionStorage }));
  const widget = await page.context().newPage();
  await widget.setViewportSize({ width: 150, height: 150 });
  await widget.goto("/widget.html");
  await widget.evaluate((s) => { for (const [k, v] of Object.entries(JSON.parse(s))) sessionStorage.setItem(k, v as string); }, state);
  await widget.reload();
  await expect(widget.locator(".name")).toHaveText("code-city-e2e");
  await expect(widget.locator(".count")).toHaveText("6");
  await widget.locator(".widget").click();
  expect(await widget.evaluate(() => (window as any).opened)).toBe(true);
});

test("live: an agent's edit lights its building and shows in the feed", async ({ page }) => {
  await page.goto("/page.html");
  await page.locator(".build").click();
  await expect(status(page)).toHaveText("6 buildings.");
  await page.locator(".live").click();
  await expect(page.locator(".live")).toHaveAttribute("aria-pressed", "true");
  await expect(status(page)).toContainText("Watching code-city-e2e");

  const file = path.join(REPO, "src/api/routes.ts"), before = fs.readFileSync(file, "utf8");
  try {
    fs.appendFileSync(file, "\nexport const more = 1;\n");
    await page.evaluate((f) => (window as any).agentAt(f), REPO);
    await expect(page.locator(".agents")).toHaveText("1 agent is working here now.");
    await expect(status(page)).toContainText("api/routes.ts changed just now", { timeout: 15_000 });
    await expect(page.locator(".feed .hot-item")).toHaveCount(1);
    await expect(page.locator(".feed")).toContainText("src/api/routes.ts");
  } finally {
    fs.writeFileSync(file, before);
  }
  await page.locator(".live").click();
  await expect(status(page)).toHaveText("Live is off.");
});
