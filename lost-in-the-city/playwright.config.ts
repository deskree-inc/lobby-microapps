import { defineConfig } from "@playwright/test";

// The end-to-end tests drive the page and the widget in the preview (dev/preview.mjs): dist/ with a stand-in for
// Lobby, for git and for the agent, on a made-up project. Build first: `npm run e2e` does. It uses the
// Mac's Chrome; CHROMIUM=<path> uses that browser instead.
const PORT = 4398;
declare const process: { env: Record<string, string | undefined> };

export default defineConfig({
  testDir: "tests",
  outputDir: "test-results",
  reporter: "list",
  timeout: 30_000,
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1280, height: 800 }, headless: true, ...(process.env.CHROMIUM ? { launchOptions: { executablePath: process.env.CHROMIUM } } : { channel: "chrome" }) },
  webServer: { command: `node dev/preview.mjs ${PORT}`, url: `http://localhost:${PORT}/`, reuseExistingServer: false },
});
