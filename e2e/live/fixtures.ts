import { test as base, expect } from "@playwright/test";
import { API_URL, TOKEN_KEY } from "../fixtures";

export { expect, API_URL };

export type LiveUser = { email: string; password: string; token: string };

/** Real signup + login against the running backend with a throwaway account (never a real person's). */
export async function createLiveUser(): Promise<LiveUser> {
  const email = `e2e+${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const password = `Pw-${Math.random().toString(36).slice(2)}-Aa1`;
  const signup = await fetch(`${API_URL}/auth/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, full_name: "E2E Tester" }),
  });
  if (!signup.ok) throw new Error(`live signup failed: ${signup.status} ${await signup.text()}`);
  const login = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: email, password }),
  });
  if (!login.ok) throw new Error(`live login failed: ${login.status}`);
  const { access_token } = await login.json();
  return { email, password, token: access_token };
}

type Fixtures = {
  /** Throwaway account; the browser starts signed in with its token. */
  liveUser: LiveUser;
  /** `await shot("step")` → test-results/live-<spec>-<step>.png */
  shot: (step: string) => Promise<void>;
};

export const test = base.extend<Fixtures>({
  liveUser: async ({ page }, provide) => {
    const health = await fetch(API_URL.replace(/\/api\/v1$/, "") + "/health").catch(() => null);
    if (!health?.ok) throw new Error("Backend is not up. Run scripts/stack.sh up (or scripts/live-e2e.sh).");
    const user = await createLiveUser();
    await page.addInitScript(([k, t]) => window.localStorage.setItem(k, t), [TOKEN_KEY, user.token]);
    await provide(user);
  },
  shot: async ({ page }, provide, testInfo) => {
    const spec = testInfo.file.split("/").pop()!.replace(/\.spec\.ts$/, "");
    await provide(async (step) => {
      await page.screenshot({ path: `test-results/live-${spec}-${step}.png`, fullPage: true });
    });
  },
});
