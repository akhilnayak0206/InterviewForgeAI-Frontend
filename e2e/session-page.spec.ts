import type { Page } from "@playwright/test";
import { ME, TOKEN_KEY, USER, expect, mockApi, test, type MockResponse } from "./fixtures";

// E2-2 (#41): one page per session.
const ID = "11111111-1111-4111-8111-111111111111";
const PATH = `/sessions/${ID}`;
const INTERVIEW_PATH = `${PATH}/interview`; // the first tab
const ENDPOINT = `GET /sessions/${ID}`;
const SESSION = {
  id: ID,
  user_id: USER.id,
  title: "Backend engineer at Acme",
  status: "active",
  summary: null,
  created_at: "2026-03-04T12:00:00Z",
  updated_at: "2026-03-04T12:00:00Z",
};
const LONG_TITLE = "W".repeat(256);

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const backLink = (page: Page) => page.getByRole("link", { name: "Back to dashboard" });
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Stubs the session endpoint and counts its calls. */
async function stubSession(page: Page, reply: MockResponse | (() => MockResponse | Promise<MockResponse>)) {
  const calls = { count: 0, documents: 0 };
  await mockApi(page, {
    ...ME,
    "GET /sessions/": { json: { items: [SESSION], total: 1, page: 1, page_size: 20 } },
    "GET /documents/": () => {
      calls.documents++;
      return { json: { items: [], total: 0, page: 1, page_size: 100 } };
    },
    [`${ENDPOINT}/interview`]: { json: { status: "not_started", is_complete: false } },
    [ENDPOINT]: () => {
      calls.count++;
      return typeof reply === "function" ? reply() : reply;
    },
  });
  return calls;
}

test.describe("signed in", () => {
  test.beforeEach(({ signedIn }) => void signedIn);

  test("shows title, status, created date and a link to the dashboard", async ({ page }) => {
    await stubSession(page, { json: SESSION });
    await page.goto(PATH);
    await expect(heading(page, SESSION.title)).toBeVisible();
    await expect(page.getByText("In progress · Mar 4, 2026")).toBeVisible();
    await expect(page).toHaveTitle("Backend engineer at Acme · InterviewForge");

    await backLink(page).click();
    await expect(heading(page, "Dashboard")).toBeVisible();
    await expect(page).toHaveTitle("Dashboard · InterviewForge");
    await page.goBack();
    await expect(heading(page, SESSION.title)).toBeVisible();
    await expect(page).toHaveTitle("Backend engineer at Acme · InterviewForge");
  });

  test("a refresh shows the same session", async ({ page }) => {
    await stubSession(page, { json: SESSION });
    await page.goto(PATH);
    await expect(heading(page, SESSION.title)).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(INTERVIEW_PATH);
    await expect(heading(page, SESSION.title)).toBeVisible();
    await expect(page).toHaveTitle("Backend engineer at Acme · InterviewForge");
  });

  test("opens on the Interview tab, and Back returns to the dashboard", async ({ page }) => {
    await stubSession(page, { json: SESSION });
    await page.goto("/");
    await page.getByRole("link", { name: new RegExp(SESSION.title) }).click();
    await expect(page).toHaveURL(INTERVIEW_PATH);
    const tabs = page.getByRole("navigation", { name: "Session" }).getByRole("link");
    await expect(tabs).toHaveText(["Interview", "Chat", "Documents", "History"]);
    await expect(tabs.first()).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 2, name: "Interview" })).toBeVisible();
    await expect(page).toHaveTitle("Backend engineer at Acme · InterviewForge");
    await page.goBack();
    await expect(heading(page, "Dashboard")).toBeVisible();
  });

  test("someone else's session: no access, asked only once", async ({ page }) => {
    const calls = await stubSession(page, { status: 403, json: { detail: "BACKEND TEXT" } });
    await page.goto(PATH);
    await expect(heading(page, "You don't have access to this session")).toBeVisible();
    await expect(page).toHaveTitle("No access · InterviewForge");
    await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
    await page.waitForTimeout(1500); // the retry delay is 1 s
    expect(calls.count).toBe(1);
    expect(calls.documents).toBe(0);
    await expect(page.getByRole("navigation", { name: "Session" })).toHaveCount(0);
    await backLink(page).click();
    await expect(heading(page, "Dashboard")).toBeVisible();
  });

  const missing: Array<[string, MockResponse]> = [
    ["unknown or deleted (404)", { status: 404, json: { detail: "BACKEND TEXT" } }],
    [
      "broken id (422)",
      { status: 422, json: { detail: [{ loc: ["path", "session_id"], msg: "BACKEND TEXT", type: "uuid_parsing" }] } },
    ],
  ];
  for (const [name, reply] of missing) {
    test(`${name}: session not found, asked only once`, async ({ page }) => {
      const calls = await stubSession(page, reply);
      await page.goto(PATH);
      await expect(heading(page, "Session not found")).toBeVisible();
      await expect(page).toHaveTitle("Session not found · InterviewForge");
      await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
      await page.waitForTimeout(1500);
      expect(calls.count).toBe(1);
      expect(calls.documents).toBe(0);
      await expect(backLink(page)).toHaveAttribute("href", "/");
    });
  }

  test("shows a loading state, and no error, until the session arrives", async ({ page, shot }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const calls = await stubSession(page, async () => (await held, { json: SESSION }));
    await page.goto(PATH);
    await expect(page.getByRole("status").filter({ hasText: "Loading session" })).toBeVisible();
    await expect(page.getByRole("heading")).toHaveCount(0);
    await shot("loading");
    expect(calls.documents).toBe(0);
    release();
    await expect(heading(page, SESSION.title)).toBeVisible();
    await expect.poll(() => calls.documents).toBe(1);
  });

  test("the session call fails: clear message, and Try again recovers", async ({ page, shot }) => {
    let up = false;
    await stubSession(page, () => (up ? { json: SESSION } : { status: 503, json: { detail: "BACKEND TEXT" } }));
    await page.goto(PATH);
    await expect(heading(page, "Could not load this session")).toBeVisible();
    await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
    await shot("load-failed");
    up = true;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(heading(page, SESSION.title)).toBeVisible();
  });

  test("the whole backend is unreachable: clear message and Try again", async ({ page, shot }) => {
    await page.route("**/api/v1/**", (route) => route.abort());
    await page.goto(PATH);
    await expect(page.getByRole("alert").filter({ hasText: "Could not load your account." })).toBeVisible();
    await shot("backend-down");
    await page.unroute("**/api/v1/**");
    await stubSession(page, { json: SESSION });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(heading(page, SESSION.title)).toBeVisible();
  });

  test("a failed background refresh keeps the session; a deleted one goes away", async ({ page }) => {
    let reply: MockResponse = { json: SESSION };
    const calls = await stubSession(page, () => reply);
    await page.clock.install();
    await page.goto(PATH);
    await expect(heading(page, SESSION.title)).toBeVisible();
    const refocus = async () => {
      await page.clock.runFor(31_000); // past staleTime
      await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
      await page.clock.runFor(2_000); // past the retry delay
    };

    reply = { status: 503, json: {} };
    await refocus();
    await expect.poll(() => calls.count).toBeGreaterThan(1);
    await expect(heading(page, SESSION.title)).toBeVisible();

    reply = { status: 404, json: {} };
    await refocus();
    await expect(heading(page, "Session not found")).toBeVisible();
  });

  for (const colorScheme of ["light", "dark"] as const) {
    test(`a 256-character title wraps on a phone (${colorScheme})`, async ({ page, shot }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 375, height: 700 });
      await stubSession(page, { json: { ...SESSION, title: LONG_TITLE } });
      await page.goto(PATH);
      await expect(heading(page, LONG_TITLE)).toBeVisible();
      expect(await overflow(page)).toBe(0);
      await shot(`long-title-phone-${colorScheme}`);
    });
  }

  test("a blank title shows as Untitled Session", async ({ page }) => {
    await stubSession(page, { json: { ...SESSION, title: "   " } });
    await page.goto(PATH);
    await expect(heading(page, "Untitled Session")).toBeVisible();
    await expect(page).toHaveTitle("Untitled Session · InterviewForge");
  });
});

test("signed out: goes to log in and never asks for the session", async ({ page }) => {
  const calls = await stubSession(page, { json: SESSION });
  await page.goto(PATH);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(SESSION.title)).toHaveCount(0);
  expect(calls.count).toBe(0);
});

test("a 401 from the session call ends in the expired-session login page", async ({ page }) => {
  await stubSession(page, { status: 401, json: { detail: "Could not validate credentials" } });
  await page.goto("/login");
  await page.evaluate((key) => localStorage.setItem(key, "stale"), TOKEN_KEY); // not via addInitScript: it would come back
  await page.goto(PATH);
  await expect(page).toHaveURL(/\/login\?reason=expired$/);
  await expect(page.getByText("Your session expired")).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_KEY)).toBeNull();
});
