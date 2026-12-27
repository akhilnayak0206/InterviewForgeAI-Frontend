import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3000);

export default defineConfig({
  use: { baseURL: `http://localhost:${PORT}`, screenshot: "on" },
  projects: [
    // Fast, deterministic, fake backend (see e2e/fixtures.ts)
    { name: "stubbed", testDir: "./e2e", testIgnore: /live\//, },
    // Real backend + real browser; run with scripts/live-e2e.sh (needs the stack up, port 3000)
    { name: "live", testDir: "./e2e/live", workers: 1, timeout: 180_000 },
  ],
  webServer: {
    command: `npm run dev -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    // Same default as API_URL in e2e/fixtures.ts, so a fresh checkout or worktree needs no .env.local.
    env: { NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000/api/v1" },
  },
});
