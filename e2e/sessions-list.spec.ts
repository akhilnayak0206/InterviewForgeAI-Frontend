import type { Page } from "@playwright/test";
import type { Session } from "../src/lib/api/types";
import { ME, expect, mockApi, test, type MockResponse } from "./fixtures";

// E2-1 (#40): the session list on the dashboard.

/** Session n. A higher number is newer. */
const session = (n: number, overrides: Partial<Session> = {}): Session => ({
  id: `s${n}`,
  user_id: "u1",
  title: `Session ${n}`,
  status: "active",
  summary: null,
  created_at: new Date(Date.UTC(2026, 0, n, 12)).toISOString(),
  updated_at: "2026-01-01T00:00:00Z",
  ...overrides,
});

/** Newest first, like the backend. */
const sessions = (count: number) => Array.from({ length: count }, (_, i) => session(count - i));

/** GET /sessions/ over `all()`, which may change between calls. `before` can delay or fail a page. */
async function mockSessions(
  page: Page,
  all: () => Session[],
  before: (pageNumber: number) => MockResponse | void | Promise<MockResponse | void> = () => {},
) {
  const requested: string[] = [];
  await mockApi(page, {
    ...ME,
    "GET /sessions/": async (route) => {
      const params = new URL(route.request().url()).searchParams;
      requested.push(params.toString());
      const number = Number(params.get("page"));
      const size = Number(params.get("page_size"));
      const failure = await before(number);
      if (failure) return failure;
      const items = all().slice((number - 1) * size, number * size);
      return { json: { items, total: all().length, page: number, page_size: size } };
    },
  });
  return requested;
}

const rows = (page: Page) => page.getByRole("list", { name: "Sessions" }).getByRole("listitem");
const loadMore = (page: Page) => page.getByRole("button", { name: "Load more" });
const ids = (page: Page) => rows(page).getByRole("link").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
const hrefs = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => `/sessions/s${from - i}`);
const down: MockResponse = { status: 503, json: { detail: "Service unavailable" } };

test.beforeEach(({ signedIn }) => void signedIn);

test("shows title, status and created date, newest first", async ({ page }) => {
  await mockSessions(page, () => [session(3), session(2, { status: "completed" }), session(1)]);
  await page.goto("/");
  await expect(rows(page)).toHaveText([
    /Session 3.*In progress · Jan 3, 2026/,
    /Session 2.*Completed · Jan 2, 2026/,
    /Session 1.*In progress · Jan 1, 2026/,
  ]);
  await expect(loadMore(page)).toHaveCount(0);
});

test("the whole row opens the session", async ({ page }) => {
  await mockSessions(page, () => sessions(2));
  await page.goto("/");
  const link = rows(page).first().getByRole("link"); // everything but the delete button (#43)
  const box = (await link.boundingBox())!;
  await link.click({ position: { x: box.width - 6, y: box.height - 6 } }); // far corner, away from the text
  await expect(page).toHaveURL(/\/sessions\/s2$/); // the page itself is #41
});

test("a session opens with the keyboard and shows a focus ring", async ({ page, shot }) => {
  await mockSessions(page, () => sessions(2));
  await page.goto("/");
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole("button", { name: "New session" }).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab"); // row 1, its delete button, row 2
  const link = rows(page).nth(1).getByRole("link");
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS("outline-style", "solid");
  await shot("keyboard-focus");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/sessions\/s1$/);
});

test("no sessions: a friendly empty state", async ({ page }) => {
  await mockSessions(page, () => []);
  await page.goto("/");
  await expect(page.getByText("No interview sessions yet")).toBeVisible();
  await expect(loadMore(page)).toHaveCount(0);
});

test("loading shows a spinner, never the empty state", async ({ page, shot }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await mockSessions(page, () => sessions(1), () => held);
  await page.goto("/");
  await expect(page.getByRole("status").filter({ hasText: "Loading sessions" })).toBeVisible();
  await expect(page.getByText("No interview sessions yet")).toHaveCount(0);
  await shot("loading");
  release();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText("Loading sessions")).toHaveCount(0);
});

test("Load more adds the next ones below, keeps the scroll position, then goes away", async ({ page }) => {
  const requested = await mockSessions(page, () => sessions(45));
  await page.goto("/");
  await expect(rows(page)).toHaveCount(20);
  await loadMore(page).scrollIntoViewIfNeeded();
  const scrollY = await page.evaluate(() => window.scrollY);
  expect(scrollY).toBeGreaterThan(0);

  await loadMore(page).click();
  await expect(rows(page)).toHaveCount(40);
  await expect(rows(page).nth(20).getByRole("link")).toBeFocused(); // first new one, so Tab continues from there
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);

  await loadMore(page).click();
  await expect(rows(page)).toHaveCount(45);
  await expect(loadMore(page)).toHaveCount(0);
  expect(await ids(page)).toEqual(hrefs(45, 1));
  expect(requested).toEqual(["page=1&page_size=20", "page=2&page_size=20", "page=3&page_size=20"]);
});

test("exactly 20 sessions: no Load more", async ({ page }) => {
  await mockSessions(page, () => sessions(20));
  await page.goto("/");
  await expect(rows(page)).toHaveCount(20);
  await expect(loadMore(page)).toHaveCount(0);
});

test("pages that overlap show no session twice, and Load more still goes away", async ({ page }) => {
  let count = 40;
  await mockSessions(page, () => sessions(count));
  await page.goto("/");
  await expect(rows(page)).toHaveCount(20); // 40..21
  count = 41; // one was added elsewhere: page 2 is now 21..2, so 21 comes again
  await loadMore(page).click();
  await expect(rows(page)).toHaveCount(39);
  await expect(rows(page).nth(20).getByRole("link")).toBeFocused();
  await loadMore(page).click();
  await expect(rows(page)).toHaveCount(40);
  expect(await ids(page)).toEqual(hrefs(40, 1));
  await expect(loadMore(page)).toHaveCount(0); // 40 shown of 41: the count must not decide this
});

test("Load more that finds nothing new goes away and keeps the focus in the list", async ({ page }) => {
  let count = 21;
  await mockSessions(page, () => sessions(count));
  await page.goto("/");
  await expect(rows(page)).toHaveCount(20);
  count = 20; // one was deleted elsewhere: page 2 is empty
  await loadMore(page).click();
  await expect(loadMore(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(20);
  await expect(rows(page).last().getByRole("link")).toBeFocused();
});

test("a failed first load shows a message, and Try again recovers", async ({ page, shot }) => {
  let up = false;
  await mockSessions(page, () => sessions(2), () => (up ? undefined : down));
  await page.goto("/");
  const alert = page.getByRole("alert").filter({ hasText: "Could not load your sessions." });
  await expect(alert).toContainText("Check your connection and try again.");
  await expect(page.getByText("No interview sessions yet")).toHaveCount(0);
  await shot("load-failed");
  up = true;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(alert).toHaveCount(0);
});

test("a failed Load more keeps the sessions, and Try again recovers", async ({ page, shot }) => {
  let up = false;
  await mockSessions(page, () => sessions(25), (number) => (number === 1 || up ? undefined : down));
  await page.goto("/");
  await loadMore(page).click();
  const alert = page.getByRole("alert").filter({ hasText: "Could not load more sessions." });
  await expect(alert).toContainText("Check your connection and try again.");
  await expect(rows(page)).toHaveCount(20);
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeFocused();
  await shot("load-more-failed");
  up = true;
  await retry.click();
  await expect(rows(page)).toHaveCount(25);
  await expect(alert).toHaveCount(0);
  await expect(retry).toHaveCount(0);
});

for (const [name, width] of [["desktop", 1280], ["phone", 375]] as const) {
  test(`long and blank titles look right (${name})`, async ({ page, shot }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.emulateMedia({ colorScheme: "dark" });
    const titles = ["x".repeat(256), "", "   ", "Backend engineer"];
    await mockSessions(page, () => titles.map((title, i) => session(9 - i, { title })));
    await page.goto("/");
    await expect(rows(page)).toHaveText([/^x{256}/, /^Untitled Session/, /^Untitled Session/, /^Backend engineer/]);
    // Nothing is wider than the screen, and the long title takes at most two lines.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const heights = await rows(page).evaluateAll((items) => items.map((li) => li.getBoundingClientRect().height));
    expect(heights[0] - heights[3]).toBeLessThan(30);
    await shot(`titles-dark-${name}`);
  });
}
