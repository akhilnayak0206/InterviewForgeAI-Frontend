import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, ME, mockApi, sseBody, TOKEN_KEY, test, type MockResponse, type MockRoutes } from "./fixtures";

// E7-1 (#53): what has to be true on every page and in every state.
const AT = "2026-03-04T12:00:00Z";
const LONG = "W".repeat(60);
const session = (n: number, more = {}) => ({
  id: `s${n}`, user_id: "u1", title: "Backend engineer at Acme", status: "active", summary: null, created_at: AT, updated_at: AT, ...more,
});
const doc = (n: number, more = {}) => ({
  id: `d${n}`, user_id: "u1", session_id: "s1", document_type: "resume", original_filename: `${LONG}.pdf`, mime_type: "application/pdf",
  file_size: 2048, status: "processed", page_count: 1, error_message: null, created_at: AT, updated_at: AT, ...more,
});
const message = (n: number, role: string, content: string) => ({ id: `m${n}`, session_id: "s1", role, content, created_at: AT });
const list = (items: unknown[], total = items.length): MockResponse => ({ json: { items, total, page: 1, page_size: 100 } });
const MARKDOWN = `## Good start\n\n- **Named** the right tools ${LONG}\n  1. \`EXPLAIN ANALYZE\`\n\n| Area | Score | Advice |\n|---|---|---|\n| ${LONG} | 7 | ${LONG} |\n\n[Docs](https://example.com)\n\n\`\`\`sql\nSELECT ${LONG}\n\`\`\``;
const DOWN: MockResponse = { status: 503, json: { detail: "TECHNICAL psycopg2 text" } };

const SESSION: MockRoutes = { ...ME, "GET /sessions/s1": { json: session(1, { title: `Backend ${LONG}` }) } };
const interview = (json: object): MockRoutes => ({
  ...SESSION, "GET /sessions/s1/interview": { json }, "GET /documents/": list([]), "GET /jobs/": list([]),
});
const QUESTION = { status: "waiting_for_answer", is_complete: false, current_question: MARKDOWN, question_number: 2, max_questions: 3 };

type Screen = {
  name: string;
  path: string;
  title: string;
  routes?: MockRoutes;
  /** Text that is there once the state is reached. */
  ready: string | RegExp;
  signedOut?: boolean;
  open?: (page: Page) => Promise<void>;
};
const TITLE = `Backend ${LONG} · InterviewForge`;
const screens: Screen[] = [
  { name: "login", path: "/login?reason=expired", title: "Log in · InterviewForge", signedOut: true, ready: "Your session expired" },
  {
    name: "login-errors", path: "/login", title: "Log in · InterviewForge", signedOut: true, ready: "Log in",
    open: async (page) => {
      await page.getByRole("button", { name: "Log in" }).click();
      await expect(page.getByText("Enter your email.")).toBeVisible();
    },
  },
  { name: "signup", path: "/signup", title: "Sign up · InterviewForge", signedOut: true, ready: "At least 8 characters" },
  { name: "not-found", path: "/nothing-here", title: "Page not found · InterviewForge", signedOut: true, ready: "Page not found" },
  { name: "dashboard-empty", path: "/", title: "Dashboard · InterviewForge", routes: { ...ME, "GET /sessions/": list([]) }, ready: "No interview sessions yet" },
  {
    name: "dashboard", path: "/", title: "Dashboard · InterviewForge", ready: "Completed",
    routes: { ...ME, "GET /sessions/": list([session(1, { title: LONG }), session(2, { status: "completed" })], 40) },
  },
  {
    name: "new-session", path: "/", title: "Dashboard · InterviewForge", ready: "Dashboard", routes: { ...ME, "GET /sessions/": list([session(1)]) },
    open: async (page) => {
      await page.getByRole("button", { name: "New session" }).click();
      await page.getByRole("button", { name: "Create session" }).click();
      await expect(page.getByText("Enter a title.")).toBeVisible();
    },
  },
  {
    name: "delete-session", path: "/", title: "Dashboard · InterviewForge", ready: "Dashboard", routes: { ...ME, "GET /sessions/": list([session(1, { title: LONG })]) },
    open: (page) => page.getByRole("button", { name: `Delete ${LONG}` }).click(),
  },
  { name: "session-no-access", path: "/sessions/s1", title: "No access · InterviewForge", routes: { ...ME, "GET /sessions/s1": { status: 403, json: { detail: "no" } } }, ready: "You don't have access" },
  { name: "session-not-found", path: "/sessions/s1", title: "Session not found · InterviewForge", routes: { ...ME, "GET /sessions/s1": { status: 404, json: { detail: "no" } } }, ready: "It may have been deleted" },
  { name: "interview-start", path: "/sessions/s1/interview", title: TITLE, ready: "Start interview",
    routes: { ...interview({ status: "not_started", is_complete: false }), "GET /documents/": list([doc(1)]), "GET /documents/d1": { json: { ...doc(1), extracted_text: `Resume ${LONG}` } } } },
  { name: "interview-question", path: "/sessions/s1/interview", title: TITLE, ready: "Question 2 of 3", routes: interview({ ...QUESTION, previous_feedback: MARKDOWN, previous_score: 64 }) },
  { name: "interview-interrupted", path: "/sessions/s1/interview", title: TITLE, ready: "Your interview was interrupted", routes: interview({ status: "interrupted", is_complete: false }) },
  { name: "interview-report", path: "/sessions/s1/interview", title: TITLE, ready: "Average score: 70",
    routes: interview({ status: "completed", is_complete: true, final_report: MARKDOWN, average_score: 70, previous_feedback: MARKDOWN, previous_score: 70 }) },
  { name: "chat-empty", path: "/sessions/s1/chat", title: TITLE, ready: "Talk to the interviewer", routes: { ...SESSION, "GET /sessions/s1/messages/": list([]) } },
  {
    name: "chat-failed-reply", path: "/sessions/s1/chat", title: TITLE, ready: "Good start",
    routes: {
      ...SESSION, "GET /sessions/s1/messages/": list([message(2, "assistant", MARKDOWN), message(1, "user", LONG)]),
      "POST /sessions/s1/chat/stream": sseBody([{ type: "error", detail: "TECHNICAL" }]),
    },
    open: async (page) => {
      await page.getByLabel("Your message").fill("Hello");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page.getByRole("button", { name: "Send again" })).toBeVisible();
    },
  },
  { name: "documents-empty", path: "/sessions/s1/documents", title: TITLE, ready: "No documents yet", routes: { ...SESSION, "GET /documents/": list([]), "GET /jobs/": list([]) } },
  {
    name: "documents", path: "/sessions/s1/documents", title: TITLE, ready: "Couldn't prepare",
    routes: {
      ...SESSION, "GET /jobs/": list([]),
      "GET /documents/": list([doc(1), doc(2, { status: "indexed" }), doc(3, { status: "failed" }), doc(4, { status: "failed", error_message: "Embedding failed: x" })]),
    },
  },
  {
    name: "document-text", path: "/sessions/s1/documents", title: TITLE, ready: "Ready",
    routes: { ...SESSION, "GET /jobs/": list([]), "GET /documents/": list([doc(1, { status: "indexed" })]), "GET /documents/d1": { json: { ...doc(1), extracted_text: `Resume ${LONG}\n`.repeat(60) } } },
    open: async (page) => {
      await page.getByRole("button", { name: /^View text/ }).click();
      await expect(page.getByRole("region", { name: "Text of the document" })).toBeVisible();
    },
  },
  { name: "history-empty", path: "/sessions/s1/history", title: TITLE, ready: "No messages yet", routes: { ...SESSION, "GET /sessions/s1/messages/": list([]) } },
  { name: "history", path: "/sessions/s1/history", title: TITLE, ready: "Good start", routes: { ...SESSION, "GET /sessions/s1/messages/": list([message(2, "assistant", MARKDOWN), message(1, "user", LONG)], 80) } },
];

/** Every request below fails, so each of these pages shows that it could not load. */
const failing: { name: string; path: string; what: string; routes: MockRoutes }[] = [
  { name: "account", path: "/", what: "Could not load your account.", routes: { "GET /auth/me": DOWN } },
  { name: "dashboard", path: "/", what: "Could not load your sessions.", routes: { ...ME, "GET /sessions/": DOWN } },
  { name: "session", path: "/sessions/s1", what: "Could not load this session", routes: { ...ME, "GET /sessions/s1": DOWN } },
  { name: "interview", path: "/sessions/s1/interview", what: "Could not load your interview.", routes: { ...SESSION, "GET /sessions/s1/interview": DOWN, "GET /documents/": DOWN, "GET /jobs/": DOWN } },
  { name: "chat", path: "/sessions/s1/chat", what: "Could not load your messages.", routes: { ...SESSION, "GET /sessions/s1/messages/": DOWN } },
  { name: "documents", path: "/sessions/s1/documents", what: "Could not load your documents.", routes: { ...SESSION, "GET /documents/": DOWN, "GET /jobs/": DOWN } },
  { name: "history", path: "/sessions/s1/history", what: "Could not load your messages.", routes: { ...SESSION, "GET /sessions/s1/messages/": DOWN } },
];

const signIn = (page: Page) => page.addInitScript((key) => window.localStorage.setItem(key, "test-token"), TOKEN_KEY);

/** Serious problems axe finds, in light and in dark mode. */
async function problems(page: Page) {
  const found: string[] = [];
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { violations } = await new AxeBuilder({ page }).analyze();
    for (const { id, impact, nodes } of violations) {
      if (impact === "serious" || impact === "critical") found.push(...nodes.map((node) => `${colorScheme} ${id}: ${node.html.slice(0, 160)}`));
    }
  }
  await page.emulateMedia({ colorScheme: "light" });
  return found;
}

/** Visible elements that stick out of the window, except inside a box that scrolls sideways by itself. */
const outside = (page: Page) =>
  page.evaluate(() => {
    const scrolls = (el: Element | null): boolean =>
      !!el && el !== document.body && (/auto|scroll/.test(getComputedStyle(el).overflowX) || scrolls(el.parentElement));
    const wide = [...document.body.querySelectorAll("*")].filter((el) => {
      const { left, right, width } = el.getBoundingClientRect();
      return width > 1 && el.checkVisibility() && (right > innerWidth + 0.5 || left < -0.5) && !scrolls(el.parentElement);
    });
    if (document.documentElement.scrollWidth > innerWidth) wide.unshift(document.documentElement);
    return wide.map((el) => el.outerHTML.slice(0, 160));
  });

for (const screen of screens) {
  test(`${screen.name}: title, no accessibility problems, fits a phone`, async ({ page, shot }) => {
    if (!screen.signedOut) await signIn(page);
    await mockApi(page, screen.routes ?? {});
    await page.goto(screen.path);
    await expect(page.getByText(screen.ready).filter({ visible: true }).first()).toBeVisible();
    await screen.open?.(page);
    await expect(page).toHaveTitle(screen.title);
    await expect(page.locator("h1:visible")).toHaveCount(1);
    expect(await problems(page)).toEqual([]);

    await page.setViewportSize({ width: 375, height: 700 });
    expect(await outside(page)).toEqual([]);
    expect(await problems(page)).toEqual([]);
    await shot(`phone-${screen.name}`);
  });
}

for (const { name, path, what, routes } of failing) {
  test(`${name} that can't load: the same message and way out everywhere`, async ({ page, shot }) => {
    await signIn(page);
    await mockApi(page, routes);
    await page.goto(path);
    const alert = page.getByRole("main").getByRole("alert").filter({ hasText: what });
    await expect(alert).toHaveText(`${what}Check your connection and try again.`, { timeout: 10_000 });
    await expect(page.getByRole("main").getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.getByText("TECHNICAL")).toHaveCount(0);
    expect(await problems(page)).toEqual([]);
    await page.setViewportSize({ width: 375, height: 700 });
    expect(await outside(page)).toEqual([]);
    await shot(`failed-${name}`);
  });
}

test("every page shows the same spinner while it loads", async ({ page }) => {
  await signIn(page);
  await page.emulateMedia({ reducedMotion: "reduce" }); // a turning spinner has no steady size
  const never = () => new Promise<MockResponse>(() => {});
  const waiting = Object.fromEntries(
    ["/sessions/", "/sessions/s1/interview", "/sessions/s1/messages/", "/documents/"].map((path) => [`GET ${path}`, never]),
  );
  await mockApi(page, { ...SESSION, "GET /jobs/": list([]), ...waiting });
  const boxes = [];
  for (const [path, label] of [
    ["/", "Loading sessions"], ["/sessions/s1/interview", "Loading your interview"], ["/sessions/s1/chat", "Loading messages"],
    ["/sessions/s1/documents", "Loading documents"], ["/sessions/s1/history", "Loading messages"],
  ]) {
    await page.goto(path);
    const status = page.getByRole("status").filter({ hasText: label });
    await expect(status).toBeVisible();
    const { x, width } = (await status.locator("svg").boundingBox())!;
    boxes.push({ x: Math.round(x), width });
  }
  expect(new Set(boxes.map((box) => JSON.stringify(box))).size).toBe(1);
});

test("on a phone, code and tables that scroll sideways can be reached and scrolled with the keyboard", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 375, height: 700 });
  await mockApi(page, { ...SESSION, "GET /sessions/s1/messages/": list([message(1, "assistant", MARKDOWN)]) });
  await page.goto("/sessions/s1/history");
  const code = page.locator("[data-streamdown=code-block-body]");
  await expect(code).toHaveAttribute("tabindex", "0");
  await page.getByRole("link", { name: "Docs" }).focus();
  await page.keyboard.press("Tab"); // the copy button
  await page.keyboard.press("Tab");
  await expect(code).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => code.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
});

test("after moving to a page, the focus is on its heading; within a session it stays on the tab", async ({ page, signedIn }) => {
  void signedIn;
  await mockApi(page, { ...interview({ status: "not_started", is_complete: false }), "GET /sessions/": list([session(1)]), "GET /sessions/s1/messages/": list([]) });
  const heading = page.locator("h1:visible");
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Backend engineer at Acme" })).toBeVisible();
  await expect(heading).not.toBeFocused(); // a fresh load starts at the top

  await page.getByRole("link", { name: "Backend engineer at Acme" }).press("Enter");
  await expect(page).toHaveURL(/\/interview$/);
  await expect(heading).toHaveText(`Backend ${LONG}`);
  await expect(heading).toBeFocused();

  await page.getByRole("link", { name: "History", exact: true }).press("Enter");
  await expect(page.getByText("No messages yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "History", exact: true })).toBeFocused();

  await page.getByRole("link", { name: "Back to dashboard" }).press("Enter");
  await expect(heading).toHaveText("Dashboard");
  await expect(heading).toBeFocused();

  await page.getByRole("button", { name: "Log out" }).press("Enter");
  await expect(heading).toHaveText("Log in");
  await expect(heading).toBeFocused();
  await page.getByRole("link", { name: "Sign up" }).press("Enter");
  await expect(heading).toHaveText("Sign up");
  await expect(heading).toBeFocused();
});
