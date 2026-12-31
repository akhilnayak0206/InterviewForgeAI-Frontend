import type { Page } from "@playwright/test";
import { createApiClient } from "../../src/lib/api/client";
import { createSession, deleteSession, listSessions } from "../../src/lib/api/sessions";
import { TOKEN_KEY } from "../fixtures";
import { API_URL, createLiveUser, expect, test } from "./fixtures";

// E2-4 (#43) against the REAL backend, one screenshot per step.

/** Signs the browser in as a new throwaway user with these sessions, created one by one. Returns their API client. */
async function newUser(page: Page, titles: string[]) {
  const { token } = await createLiveUser();
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [TOKEN_KEY, token]);
  const client = createApiClient({ baseUrl: API_URL, getToken: () => token });
  for (const title of titles) await createSession(client, { title });
  return client;
}

const rows = (page: Page) => page.getByRole("list", { name: "Sessions" }).getByRole("listitem");
const titles = (page: Page) => rows(page).getByRole("link").locator("span").allTextContents();
const deleteButton = (page: Page, title: string) => page.getByRole("button", { name: `Delete ${title}`, exact: true });
const confirmButton = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "Delete session" });
const toast = (page: Page) => page.getByRole("status").getByText("Session deleted");
/** Viewport only: the `shot` fixture takes the full page, which moves fixed toasts and dialogs. */
const shot = (page: Page, step: string) =>
  page.screenshot({ path: `test-results/live-delete-session-${step}.png`, style: "nextjs-portal { display: none }" });

test("cancel, delete, already deleted elsewhere, delete the last one", async ({ page }) => {
  const client = await newUser(page, ["Data analyst", "Frontend developer", "Backend engineer"]);
  await page.goto("/");
  await expect(rows(page)).toHaveCount(3);
  await shot(page, "01-list");

  await deleteButton(page, "Backend engineer").click();
  await expect(page.getByRole("dialog", { name: "Delete “Backend engineer”?" })).toBeVisible();
  await shot(page, "02-confirm");

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(rows(page)).toHaveCount(3);
  await shot(page, "03-cancelled");

  await deleteButton(page, "Backend engineer").click();
  await confirmButton(page).click();
  await expect(toast(page)).toBeVisible();
  await expect.poll(() => titles(page)).toEqual(["Frontend developer", "Data analyst"]);
  await shot(page, "04-deleted");
  await expect(toast(page)).toHaveCount(0, { timeout: 8000 });

  const { items } = await listSessions(client);
  expect(items.map((item) => item.title)).toEqual(["Frontend developer", "Data analyst"]); // really gone
  await deleteSession(client, items[0].id); // "another tab"
  await deleteButton(page, "Frontend developer").click();
  await confirmButton(page).click();
  await expect(toast(page)).toBeVisible();
  await expect.poll(() => titles(page)).toEqual(["Data analyst"]);
  await shot(page, "05-already-deleted-elsewhere");
  await expect(toast(page)).toHaveCount(0, { timeout: 8000 });

  await deleteButton(page, "Data analyst").click();
  await confirmButton(page).click();
  await expect(page.getByText("No interview sessions yet")).toBeVisible();
  await expect(toast(page)).toBeVisible();
  await shot(page, "06-last-one-deleted");
});

test("two pages loaded, then one deleted", async ({ page }) => {
  const all = Array.from({ length: 45 }, (_, i) => `Practice session ${i + 1}`);
  await newUser(page, all);
  const newestFirst = [...all].reverse();
  const loadMore = page.getByRole("button", { name: "Load more" });
  await page.goto("/");
  await loadMore.click();
  await expect(rows(page)).toHaveCount(40);
  await deleteButton(page, "Practice session 26").scrollIntoViewIfNeeded(); // the end of page 1
  await shot(page, "07-two-pages-before");

  await deleteButton(page, "Practice session 26").click();
  await confirmButton(page).click();
  await expect(toast(page)).toBeVisible();
  const left = newestFirst.filter((title) => title !== "Practice session 26");
  await expect.poll(() => titles(page)).toEqual(left.slice(0, 40));
  await shot(page, "08-two-pages-after");
  await loadMore.click();
  await expect(loadMore).toHaveCount(0);
  expect(await titles(page)).toEqual(left);
});

test("phone width, long name, dark mode", async ({ page }) => {
  const long = "Senior platform engineer ".repeat(10).trim();
  await newUser(page, ["Data analyst", "Backend engineer", long]);
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto("/");
  await expect(rows(page)).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await shot(page, "09-phone-list");
  await deleteButton(page, long).click();
  await expect(confirmButton(page)).toBeInViewport({ ratio: 1 });
  await shot(page, "10-phone-long-name");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot(page, "11-phone-dark");
  await confirmButton(page).click();
  await expect(toast(page)).toBeInViewport({ ratio: 1 });
  await expect(rows(page)).toHaveCount(2);
  await shot(page, "12-phone-deleted");
});
