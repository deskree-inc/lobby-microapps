import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  outputDir: "test-results",
  reporter: "list",
  timeout: 60_000,
  // One Lobby at a time, as Lobby's own end-to-end tests run.
  workers: 1,
});
