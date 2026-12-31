import type { Page } from "@playwright/test";
import type { Session } from "../src/lib/api/types";
import { ME, expect, mockApi, test, type MockResponse } from "./fixtures";

// E2-4 (#43): delete a session from the dashboard.

const session = (n: number, title = `Session ${n}`): Session => ({
  id: `s${n}`,
  user_id: "u1",
  title,
  status: "active",
  summary: null,
  created_at: new Date(Date.UTC(2026, 0, n, 12)).toISOString(),
  updated_at: "2026-01-01T00:00:00Z",
});
/** Newest first, like the backend. */
const sessions = (count: number) => Array.from({ length: count }, (_, i) => session(count - i));

/**
 * A small backend that really deletes. `onDelete` and `onList` run first and may delay or fail the call.
 * `deleted` lists the ids DELETE was called with; `remove` deletes without the page knowing.
 */
async function mockSessions(
  page: Page,
  initial: Session[],
  {
    onDelete = () => {},
    onList = () => {},
  }: Partial<Record<"onDelete" | "onList", () => MockResponse | void | Promise<MockResponse | void>>> = {},
) {
  let all = initial;
  const deleted: string[] = [];
  const remove = (id: string) => (all = all.filter((item) => item.id !== id));
  await mockApi(page, {
    ...ME,
    "GET /sessions/": async (route) => {
      const params = new URL(route.request().url()).searchParams;
      const number = Number(params.get("page"));
      const size = Number(params.get("page_size"));
      const failure = await onList();
      if (failure) return failure;
      return { json: { items: all.slice((number - 1) * size, number * size), total: all.length, page: number, page_size: size } };
    },
    ...Object.fromEntries(
      initial.map((item) => [
        `DELETE /sessions/${item.id}`,
        async () => {
          deleted.push(item.id);
          const failure = await onDelete();
          if (failure) return failure;
          if (!all.includes(item)) return { status: 404, json: { detail: "Session not found." } };
          remove(item.id);
          return { json: item };
        },
      ]),
    ),
  });
  return { deleted, remove };
}

const rows = (page: Page) => page.getByRole("list", { name: "Sessions" }).getByRole("listitem");
const titles = (page: Page) => rows(page).getByRole("link").locator("span").allTextContents();
const names = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => `Session ${from - i}`);
const deleteButton = (page: Page, title: string) => page.getByRole("button", { name: `Delete ${title}`, exact: true });
const confirmButton = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "Delete session" });
const toast = (page: Page, text: string) => page.getByRole("status").getByText(text);
const loadMore = (page: Page) => page.getByRole("button", { name: "Load more" });
/** Viewport only: a full-page picture moves fixed toasts and dialogs. */
const snap = (page: Page, step: string) =>
  page.screenshot({ path: `test-results/delete-session-${step}.png`, style: "nextjs-portal { display: none }" });

/** A promise and the function that resolves it, to hold a response back. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, opened };
}

test.beforeEach(({ signedIn }) => void signedIn);

test("asks first, naming the session, and does not open it", async ({ page }) => {
  const { deleted } = await mockSessions(page, sessions(3));
  await page.goto("/");
  await deleteButton(page, "Session 2").click();
  const dialog = page.getByRole("dialog", { name: "Delete “Session 2”?" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription("Its messages and documents are deleted too. This cannot be undone.");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(page).toHaveURL("/");
  expect(deleted).toEqual([]);
});

test("confirming removes the session and shows a notification", async ({ page }) => {
  const { deleted } = await mockSessions(page, sessions(3));
  await page.goto("/");
  await deleteButton(page, "Session 2").click();
  await confirmButton(page).click();
  await expect(toast(page, "Session deleted")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => titles(page)).toEqual(["Session 3", "Session 1"]);
  await expect(page).toHaveURL("/");
  expect(deleted).toEqual(["s2"]);
});

for (const how of ["Cancel", "Esc"] as const) {
  test(`${how} changes nothing`, async ({ page }) => {
    const { deleted } = await mockSessions(page, sessions(2));
    await page.goto("/");
    await deleteButton(page, "Session 2").click();
    if (how === "Esc") await page.keyboard.press("Escape");
    else await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(deleteButton(page, "Session 2")).toBeFocused();
    expect(await titles(page)).toEqual(names(2, 1));
    await expect(toast(page, "Session deleted")).toHaveCount(0);
    expect(deleted).toEqual([]);
  });
}

test("a failed delete keeps the session, says why, and can be tried again", async ({ page }) => {
  let up = false;
  await mockSessions(page, sessions(2), {
    onDelete: () => (up ? undefined : { status: 503, json: { detail: "Service unavailable" } }),
  });
  await page.goto("/");
  await deleteButton(page, "Session 2").click();
  await confirmButton(page).click();
  await expect(toast(page, "Could not delete the session.")).toHaveText(
    "Error: Could not delete the session. Service unavailable",
  );
  expect(await titles(page)).toEqual(names(2, 1));
  await expect(deleteButton(page, "Session 2")).toBeFocused();
  await snap(page, "failed");
  up = true;
  await page.keyboard.press("Enter");
  await confirmButton(page).click();
  await expect(rows(page)).toHaveCount(1);
});

test("no connection: the session stays and the message says so", async ({ page, context }) => {
  await mockSessions(page, sessions(1));
  await page.goto("/");
  await expect(rows(page)).toHaveCount(1);
  await page.route("**/sessions/s1", (route) => route.abort());
  await context.setOffline(true);
  await deleteButton(page, "Session 1").click();
  await confirmButton(page).click();
  await expect(toast(page, "Can't reach the server.")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
});

test("an expired login goes to the login page without a second message", async ({ page }) => {
  await mockSessions(page, sessions(1), {
    onDelete: () => ({ status: 401, json: { detail: "Could not validate credentials." } }),
  });
  await page.goto("/");
  await deleteButton(page, "Session 1").click();
  // The token fixture signs in again on every page load, but this redirect is not a page load.
  await confirmButton(page).click();
  await expect(page).toHaveURL(/\/login\?reason=expired$/);
  await expect(toast(page, "Could not delete")).toHaveCount(0);
});

test("already deleted in another tab: it just leaves the list", async ({ page }) => {
  const { remove } = await mockSessions(page, sessions(2));
  await page.goto("/");
  await expect(rows(page)).toHaveCount(2);
  remove("s2");
  await deleteButton(page, "Session 2").click();
  await confirmButton(page).click();
  await expect(toast(page, "Session deleted")).toBeVisible();
  await expect.poll(() => titles(page)).toEqual(["Session 1"]);
  await expect(page.getByText(/error|not found|could not/i)).toHaveCount(0);
});

test("while deleting, the button is busy and a second press does nothing", async ({ page }) => {
  const { open, opened } = gate();
  const { deleted } = await mockSessions(page, sessions(2), { onDelete: () => opened });
  await page.goto("/");
  await deleteButton(page, "Session 2").click();
  await confirmButton(page).click();
  await expect(deleteButton(page, "Session 2")).toHaveAttribute("aria-disabled", "true");
  await expect(deleteButton(page, "Session 2")).toBeFocused();
  await snap(page, "deleting");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  open();
  await expect(rows(page)).toHaveCount(1);
  expect(deleted).toEqual(["s2"]);
});

test("deleting the last session shows the empty state", async ({ page }) => {
  await mockSessions(page, sessions(1));
  await page.goto("/");
  await deleteButton(page, "Session 1").click();
  await confirmButton(page).click();
  await expect(page.getByText("No interview sessions yet")).toBeVisible();
  await expect(toast(page, "Session deleted")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeFocused();
});

test("keyboard only: delete, then the focus is on the next row, or the previous one at the end", async ({ page }) => {
  await mockSessions(page, sessions(3));
  await page.goto("/");
  await expect(rows(page)).toHaveCount(3);
  await rows(page).nth(1).getByRole("link").focus();
  await page.keyboard.press("Tab");
  await expect(deleteButton(page, "Session 2")).toBeFocused();
  await expect(deleteButton(page, "Session 2")).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab"); // Cancel has the focus first
  await page.keyboard.press("Enter");
  await expect(rows(page)).toHaveCount(2);
  await expect(deleteButton(page, "Session 1")).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(rows(page)).toHaveCount(1);
  await expect(deleteButton(page, "Session 3")).toBeFocused();
  await expect(page).toHaveURL("/");
});

test("two pages loaded: nothing is skipped or repeated after deleting", async ({ page }) => {
  await mockSessions(page, sessions(45));
  await page.goto("/");
  await loadMore(page).click();
  await expect(rows(page)).toHaveCount(40);
  await deleteButton(page, "Session 40").click();
  await confirmButton(page).click();
  await expect.poll(() => titles(page)).toEqual(names(45, 5).filter((name) => name !== "Session 40"));
  await loadMore(page).click();
  await expect(loadMore(page)).toHaveCount(0);
  expect(await titles(page)).toEqual(names(45, 1).filter((name) => name !== "Session 40"));
});

test("Load more waits until the list is up to date after a delete", async ({ page }) => {
  let held = Promise.resolve();
  await mockSessions(page, sessions(45), { onList: () => held });
  await page.goto("/");
  await expect(rows(page)).toHaveCount(20);
  const { open, opened } = gate();
  held = opened;
  await deleteButton(page, "Session 40").click();
  await confirmButton(page).click();
  await expect(rows(page)).toHaveCount(19); // gone at once, before the list is loaded again
  await expect(loadMore(page)).toBeDisabled();
  open();
  await loadMore(page).click();
  await expect(rows(page)).toHaveCount(40);
  expect(await titles(page)).toEqual(names(45, 5).filter((name) => name !== "Session 40"));
});

test("the session leaves the list even if loading the list again fails", async ({ page }) => {
  let up = true;
  await mockSessions(page, sessions(2), { onList: () => (up ? undefined : { status: 503, json: {} }) });
  await page.goto("/");
  await expect(rows(page)).toHaveCount(2);
  up = false;
  await deleteButton(page, "Session 2").click();
  await confirmButton(page).click();
  await expect(toast(page, "Session deleted")).toBeVisible();
  await expect.poll(() => titles(page)).toEqual(["Session 1"]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the confirm button is red and readable (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await mockSessions(page, sessions(2));
    await page.goto("/");
    await deleteButton(page, "Session 2").click();
    const { background, contrast } = await confirmButton(page).evaluate((button) => {
      const rgb = (color: string) => color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
      const luminance = (color: string) => {
        const [r, g, b] = rgb(color).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const style = getComputedStyle(button);
      const [dark, light] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => a - b);
      return { background: rgb(style.backgroundColor), contrast: (light + 0.05) / (dark + 0.05) };
    });
    expect(background[0]).toBeGreaterThan(1.8 * Math.max(background[1], background[2]));
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await snap(page, `dialog-${colorScheme}`);
  });
}

test("phone: very long and blank names fit", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const long = "x".repeat(256);
  await mockSessions(page, [session(3, long), session(2, "   "), session(1)]);
  await page.goto("/");
  await expect(deleteButton(page, "Untitled Session")).toBeInViewport({ ratio: 1 });
  const size = (await deleteButton(page, "Untitled Session").boundingBox())!;
  expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
  await deleteButton(page, long).click();
  await expect(page.getByRole("dialog")).toBeInViewport({ ratio: 1 });
  await expect(confirmButton(page)).toBeInViewport({ ratio: 1 });
  expect(await page.getByRole("dialog").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await snap(page, "phone-long-name");
  await confirmButton(page).click();
  await expect(toast(page, "Session deleted")).toBeInViewport({ ratio: 1 });
  await expect(rows(page)).toHaveCount(2);
});
