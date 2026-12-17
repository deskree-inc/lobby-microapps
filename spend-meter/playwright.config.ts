import { defineConfig } from "@playwright/test";

// The end-to-end tests drive the page and the widget in the preview (dev/preview.mjs): dist/ with a stand-in for
// Lobby. Build first: `npm run e2e` does. PW_CHROMIUM names a Chromium to use instead of the installed Chrome.
const PORT = 4393;

export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  outputDir: "test-results",
  reporter: "list",
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1100, height: 760 },
    headless: true,
    ...(process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } } : { channel: "chrome" }),
  },
  webServer: { command: `node dev/preview.mjs ${PORT}`, url: `http://localhost:${PORT}/`, reuseExistingServer: false },
});
