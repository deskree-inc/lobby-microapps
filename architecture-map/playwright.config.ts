import { defineConfig } from "@playwright/test";

// The end-to-end tests drive the page in the preview (dev/preview.mjs): dist/ with a stand-in for Lobby, git and the
// agent, on one made-up project. Build first: `npm run e2e` does.
const PORT = 4391;

export default defineConfig({
  testDir: "tests",
  outputDir: "test-results",
  reporter: "list",
  timeout: 60_000,
  // (the Chrome installed on the Mac: nothing to download)
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1400, height: 900 }, channel: "chrome", headless: true },
  webServer: { command: `node dev/preview.mjs ${PORT}`, url: `http://localhost:${PORT}/`, reuseExistingServer: false },
});
