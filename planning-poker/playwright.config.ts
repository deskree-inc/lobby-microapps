import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  outputDir: "test-results",
  reporter: "list",
  timeout: 60_000,
  // Each test launches its own Lobby instance; run them one at a time.
  workers: 1,
});
