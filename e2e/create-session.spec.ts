import type { Page } from "@playwright/test";
import type { Session } from "../src/lib/api/types";
import { API_URL, ME, expect, mockApi, test, type MockResponse } from "./fixtures";

// E2-3 (#42): create a session from the dashboard.

const session = (n: number, title: string): Session => ({
  id: `s${n}`,
  user_id: "u1",
  title,
  status: "active",
  summary: null,
  created_at: new Date(Date.UTC(2026, 0, n, 12)).toISOString(),
  updated_at: "2026-01-01T00:00:00Z",
});

/** A small in-memory backend. Returns the titles sent to POST /sessions/. `before` can delay or fail a create. */
async function mockSessions(
  page: Page,
  existing: string[] = [],
  before: () => MockResponse | void | Promise<MockResponse | void> = () => {},
) {
  const sessions = existing.map((title, i) => session(existing.length - i, title));
  const sent: string[] = [];
  await mockApi(page, {
    ...ME,
    "GET /sessions/": () => ({ json: { items: sessions, total: sessions.length, page: 1, page_size: 20 } }),
    "POST /sessions/": async (route) => {
      const { title } = route.request().postDataJSON();
      sent.push(title);
      const failure = await before();
      if (failure) return failure;
      const created = session(sessions.length + 1, title);
      sessions.unshift(created);
      return { status: 201, json: created };
    },
    // No "GET /sessions/{id}" stub: the new page must open from the create response alone.
  });
  return sent;
}

const openers = (page: Page) => page.getByRole("button", { name: "New session" });
const dialog = (page: Page) => page.getByRole("dialog", { name: "New session" });
const title = (page: Page) => dialog(page).getByLabel("Title");
const submit = (page: Page) => dialog(page).getByRole("button", { name: "Create session" });
const rows = (page: Page) => page.getByRole("list", { name: "Sessions" }).getByRole("listitem");
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });

/** Holds every create until `release()`. */
function hold() {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  return { held, release: () => release() };
}

test.beforeEach(({ signedIn }) => void signedIn);

test("New session is on the dashboard while loading, when empty (twice) and with sessions", async ({ page }) => {
  await mockSessions(page);
  await page.goto("/");
  await expect(openers(page).first()).toBeVisible();
  await expect(page.getByText("No interview sessions yet")).toBeVisible();
  await expect(openers(page)).toHaveCount(2);

  await mockSessions(page, ["Data analyst"]);
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(openers(page)).toHaveCount(1);
});

for (const [name, index] of [["heading", 0], ["empty state", 1]] as const) {
  test(`create from the ${name}: opens the session, trimmed and without loading it again`, async ({ page }) => {
    const sent = await mockSessions(page);
    await page.goto("/");
    await openers(page).nth(index).click();
    await expect(title(page)).toBeFocused();
    await title(page).fill("  Backend engineer  ");
    const refetched: string[] = [];
    page.on("request", (request) => {
      if (request.url().startsWith(`${API_URL}/sessions/s1`)) refetched.push(request.method());
    });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/sessions\/s1(\/documents)?$/);
    await expect(heading(page, "Backend engineer")).toBeVisible();
    expect(sent).toEqual(["Backend engineer"]);
    expect(refetched).toEqual([]);
  });
}

for (const how of ["the link", "the browser's back button"]) {
  test(`back on the dashboard with ${how}: the new session is on top and the dialog is closed`, async ({ page }) => {
    await mockSessions(page, ["Data analyst"]);
    await page.goto("/");
    await openers(page).click();
    await title(page).fill("Backend engineer");
    await submit(page).click();
    await expect(heading(page, "Backend engineer")).toBeVisible();
    if (how === "the link") await page.getByRole("link", { name: "Back to dashboard" }).click();
    else await page.goBack();
    await expect(rows(page)).toHaveText([/^Backend engineer/, /^Data analyst/]);
    await expect(dialog(page)).toHaveCount(0);

    // The next one starts from an empty form.
    await openers(page).click();
    await expect(title(page)).toHaveValue("");
    await expect(submit(page)).toBeEnabled();
  });
}

test("an empty, blank or too long title shows a message and sends nothing", async ({ page, shot }) => {
  const sent = await mockSessions(page);
  await page.goto("/");
  await openers(page).first().click();
  for (const value of ["", "    "]) {
    await title(page).fill(value);
    await submit(page).click();
    await expect(title(page)).toHaveAccessibleDescription("Enter a title.");
    await expect(title(page)).toBeFocused();
  }
  await title(page).fill("x".repeat(257));
  await expect(dialog(page).getByText("Enter a title.")).toHaveCount(0); // typing clears the old message
  await submit(page).click();
  await expect(title(page)).toHaveAccessibleDescription("Use 256 characters or fewer. This title has 257.");
  await expect(title(page)).toHaveValue("x".repeat(257));
  await shot("too-long");
  expect(sent).toEqual([]);

  // Exactly 256 is fine, spaces around it don't count, and an emoji is one character.
  const longest = "👩" + "x".repeat(255);
  await title(page).fill(`  ${longest}  `);
  await submit(page).click();
  await expect(heading(page, longest)).toBeVisible();
  expect(sent).toEqual([longest]);
});

for (const [name, failure] of [
  ["a server error", { status: 500, json: { detail: "psycopg.OperationalError" } }],
  ["a validation error", { status: 422, json: { detail: [{ loc: ["body", "title"], msg: "String type", type: "x" }] } }],
] as const) {
  test(`${name}: a clear message, the title is kept, and trying again works`, async ({ page, shot }) => {
    let up = false;
    const sent = await mockSessions(page, [], () => (up ? undefined : { ...failure }));
    await page.goto("/");
    await openers(page).first().click();
    await title(page).fill("Backend engineer");
    await submit(page).click();
    const alert = dialog(page).getByRole("alert");
    await expect(alert).toHaveText("Could not create the session. Check your connection and try again.");
    await expect(title(page)).toHaveValue("Backend engineer");
    await expect(title(page)).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
    if (name === "a server error") await shot("failed");
    up = true;
    await submit(page).click();
    await expect(heading(page, "Backend engineer")).toBeVisible();
    expect(sent).toHaveLength(2);
  });
}

test("offline: fails now with the title kept, and is not sent later", async ({ page, context }) => {
  const sent = await mockSessions(page);
  await page.goto("/");
  await openers(page).first().click();
  await title(page).fill("Backend engineer");
  await context.setOffline(true);
  await page.route("**/sessions/", (route) => route.abort("internetdisconnected"));
  await submit(page).click();
  await expect(dialog(page).getByRole("alert")).toContainText("Could not create the session.");
  await expect(title(page)).toHaveValue("Backend engineer");
  await page.unroute("**/sessions/");
  await context.setOffline(false);
  await expect(submit(page)).toBeEnabled();
  expect(sent).toEqual([]);
});

test("a double click creates one session, and the dialog stays busy until it is done", async ({ page, shot }) => {
  const { held, release } = hold();
  const sent = await mockSessions(page, [], () => held);
  await page.goto("/");
  await openers(page).first().click();
  await title(page).fill("Backend engineer");
  // Two clicks in the same frame, before React can disable the button.
  await submit(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(submit(page)).toBeDisabled();
  await expect(submit(page)).toHaveAttribute("aria-busy", "true");
  await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeDisabled();
  await title(page).press("Enter");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await shot("creating");
  release();
  await expect(heading(page, "Backend engineer")).toBeVisible();
  expect(sent).toHaveLength(1);
});

for (const how of ["Cancel", "Escape"]) {
  test(`${how} creates nothing and gives focus back to the button that opened it`, async ({ page }) => {
    const sent = await mockSessions(page);
    await page.goto("/");
    await expect(openers(page)).toHaveCount(2);
    for (const index of [0, 1]) {
      await openers(page).nth(index).focus();
      await page.keyboard.press("Enter");
      await expect(title(page)).toHaveValue(""); // what was typed last time is gone
      await title(page).fill("Never mind");
      if (how === "Cancel") await dialog(page).getByRole("button", { name: "Cancel" }).click();
      else await page.keyboard.press("Escape");
      // The browser reports "close" a few ms after hiding the dialog, so wait until it is really gone.
      await expect(page.locator("dialog")).toHaveCount(0);
      await expect(openers(page).nth(index)).toBeFocused();
    }
    expect(sent).toEqual([]);
  });
}

test("leaving with the browser's back button while the dialog is open closes it", async ({ page }) => {
  await mockSessions(page, ["Data analyst"]);
  await page.goto("/");
  await rows(page).getByRole("link").click();
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await openers(page).click();
  await expect(dialog(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/sessions\/s1(\/documents)?$/);
  await page.goForward();
  await expect(rows(page)).toHaveCount(1);
  await expect(dialog(page)).toHaveCount(0);
});

test("fits a phone in dark mode, with an error showing", async ({ page, shot }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.emulateMedia({ colorScheme: "dark" });
  await mockSessions(page);
  await page.goto("/");
  await openers(page).last().click();
  await submit(page).click();
  await expect(dialog(page).getByText("Enter a title.")).toBeVisible();
  const box = (await dialog(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await shot("phone-dark");
});
