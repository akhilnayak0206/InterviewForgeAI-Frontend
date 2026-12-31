import { test as base, expect, type Page, type Route } from "@playwright/test";

export { expect };

/** Must equal the base URL the app uses (NEXT_PUBLIC_API_URL). */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000/api/v1";

/** localStorage key for the login token. Must match TOKEN_KEY in src/lib/auth/tokenStore.ts. */
export const TOKEN_KEY = "interviewforge.token";

export type MockResponse = {
  status?: number;
  /** Sent as JSON. */
  json?: unknown;
  /** Sent as-is (use with contentType, e.g. for SSE). */
  body?: string;
  contentType?: string;
};
/** Keys look like "GET /auth/me" — method + path relative to API_URL, exactly as the app calls it (trailing slash included). */
export type MockRoutes = Record<string, MockResponse | ((route: Route) => MockResponse | Promise<MockResponse>)>;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
};

/**
 * Stub the backend. Handles CORS preflight. Any call without a matching route fails
 * with 501 so a test can never silently hit a real backend or an unplanned endpoint.
 */
export async function mockApi(page: Page, routes: MockRoutes): Promise<void> {
  await page.route(`${API_URL}/**`, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: CORS });
    }
    const path = new URL(request.url()).pathname.replace(new URL(API_URL).pathname, "");
    const key = `${request.method()} ${path}`;
    const handler = routes[key];
    if (!handler) {
      console.warn(`[mockApi] no stub for ${key}`);
      return route.fulfill({
        status: 501,
        headers: CORS,
        contentType: "application/json",
        body: JSON.stringify({ detail: `No mock for ${key}` }),
      });
    }
    const res = typeof handler === "function" ? await handler(route) : handler;
    return route.fulfill({
      status: res.status ?? 200,
      headers: CORS,
      contentType: res.contentType ?? "application/json",
      body: res.body ?? JSON.stringify(res.json ?? {}),
    });
  });
}

/** The user `GET /auth/me` returns in stubbed tests. Pages inside (app) need `mockApi(page, { ...ME })` and `signedIn`. */
export const USER = {
  id: "u1",
  email: "test@example.com",
  full_name: "Test User",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};
export const ME: MockRoutes = {
  "GET /auth/me": { json: USER },
  // The Interview and Documents tabs ask for running jobs. None, unless a test says otherwise.
  "GET /jobs/": { json: { items: [], total: 0, page: 1, page_size: 100 } },
};

/** Build a text/event-stream body from events, matching the backend's `data: {json}\n\n` format. */
export function sseBody(events: Array<Record<string, unknown>>): MockResponse {
  return {
    contentType: "text/event-stream",
    body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""),
  };
}

type Fixtures = {
  /** Sets a login token before any page script runs. */
  signedIn: void;
  /** `await shot("step-name")` saves test-results/<spec>-<step>.png */
  shot: (step: string) => Promise<void>;
};

export const test = base.extend<Fixtures>({
  signedIn: [
    async ({ page }, provide) => {
      await page.addInitScript(
        ([key]) => window.localStorage.setItem(key, "test-token"),
        [TOKEN_KEY],
      );
      await provide();
    },
    { auto: false },
  ],
  shot: async ({ page }, provide, testInfo) => {
    const spec = testInfo.file.split("/").pop()!.replace(/\.spec\.ts$/, "");
    await provide(async (step) => {
      await page.screenshot({ path: `test-results/${spec}-${step}.png`, fullPage: true });
    });
  },
});
