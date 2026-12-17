import { defineConfig } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The end-to-end tests drive the page and the widget in the preview (dev/preview.mjs): dist/ with a stand-in for
// Lobby whose commands.run really runs git, on a small repository made here. Build first: `npm run e2e` does.
// PW_CHROMIUM names a Chromium to use instead of the installed Chrome.
const PORT = 4393;
export const REPO = path.join(os.tmpdir(), "code-city-e2e");
if (!process.env.TEST_WORKER_INDEX) {
  fs.rmSync(REPO, { recursive: true, force: true });
  for (const [f, n] of [["src/api/server.ts", 9000], ["src/api/routes.ts", 3000], ["src/ui/app.tsx", 12000], ["src/ui/button.tsx", 800], ["docs/guide.md", 2500], ["package.json", 400]] as const) {
    fs.mkdirSync(path.join(REPO, path.dirname(f)), { recursive: true });
    fs.writeFileSync(path.join(REPO, f), "x".repeat(n));
  }
  const git = (...a: string[]) => execFileSync("git", ["-C", REPO, "-c", "user.name=t", "-c", "user.email=nobody", ...a]);
  git("init", "-q"); git("add", "-A"); git("commit", "-qm", "one");
  fs.appendFileSync(path.join(REPO, "src/ui/app.tsx"), "y".repeat(100)); git("commit", "-qam", "two");
}

export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  outputDir: "test-results",
  reporter: "list",
  timeout: 60_000,
  workers: 1,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1200, height: 780 },
    headless: true,
    launchOptions: {
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
      ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    },
    ...(process.env.PW_CHROMIUM ? {} : { channel: "chrome" }),
  },
  webServer: { command: `node dev/preview.mjs ${PORT}`, url: `http://localhost:${PORT}/`, reuseExistingServer: false, env: { PREVIEW_REPOS: REPO } },
});
