import { defineConfig } from "@playwright/test";

// The end-to-end tests drive the page and the widget in the preview (dev/preview.mjs): dist/ with a stand-in for
// Lobby. Build first: `npm run e2e` does. PW_CHROMIUM names a Chromium to use instead of the installed Chrome.
const PORT = 4417;

export default defineConfig({
  testDir: "tests/preview",
  outputDir: "test-results",
  reporter: "list",
  timeout: 30_000,
  fullyParallel: true,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1200, height: 800 },
    headless: true,
    locale: "en-GB",
    ...(process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM, args: process.env.NO_SANDBOX ? ["--no-sandbox"] : [] } } : { channel: "chrome" }),
  },
  webServer: { command: `node dev/preview.mjs ${PORT}`, url: `http://localhost:${PORT}/`, reuseExistingServer: false },
});
