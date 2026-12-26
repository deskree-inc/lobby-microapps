import { defineConfig } from "@playwright/test";

// The tests in a real Lobby (tests/lobby): one Lobby, or two and a relay, each on a profile of its own.
export default defineConfig({ testDir: "tests/lobby", outputDir: "test-results/lobby", reporter: "list", timeout: 60_000, workers: 1 });
