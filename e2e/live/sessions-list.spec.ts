import type { Page } from "@playwright/test";
import { createApiClient } from "../../src/lib/api/client";
import { createSession } from "../../src/lib/api/sessions";
import { TOKEN_KEY } from "../fixtures";
import { API_URL, createLiveUser, expect, test } from "./fixtures";

// E2-1 (#40) against the REAL backend, one screenshot per step.

/** Signs the browser in as a new throwaway user. Returns `add`, which creates sessions one by one. */
async function newUser(page: Page) {
  const { token } = await createLiveUser();
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [TOKEN_KEY, token]);
  const client = createApiClient({ baseUrl: API_URL, getToken: () => token });
  return async (...titles: string[]) => {
    for (const title of titles) await createSession(client, { title });
  };
}

const rows = (page: Page) => page.getByRole("list", { name: "Sessions" }).getByRole("listitem");

test("empty, a few, open one, more than 20", async ({ page, shot }) => {
  const add = await newUser(page);
  const loadMore = page.getByRole("button", { name: "Load more" });

  await page.goto("/");
  await expect(page.getByText("No interview sessions yet")).toBeVisible();
  await shot("1-empty");

  await add("Data analyst", "Frontend developer", "Backend engineer at a startup");
  await page.reload();
  await expect(rows(page)).toHaveText([/^Backend engineer.*In progress/, /^Frontend developer/, /^Data analyst/]);
  await shot("2-a-few");

  await rows(page).nth(1).getByRole("link").click();
  await expect(page).toHaveURL(/\/sessions\/[0-9a-f-]{36}\/interview$/); // the page itself is #41

  await add(...Array.from({ length: 22 }, (_, i) => `Practice session ${i + 1}`));
  await page.goto("/");
  await expect(rows(page)).toHaveCount(20);
  await expect(loadMore).toBeVisible();
  await shot("3-before-load-more");

  await add("Added in another tab"); // pushes a session we already show onto page 2
  await loadMore.click();
  await expect(loadMore).toHaveCount(0);
  await expect(rows(page)).toHaveCount(25);
  const hrefs = await rows(page).getByRole("link").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  expect(new Set(hrefs).size).toBe(25);
  await shot("4-after-load-more");
});

test("long and blank titles, phone width", async ({ page, shot }) => {
  const add = await newUser(page);
  await add("Backend engineer", "   ", "", "Senior platform engineer ".repeat(10).trim(), "x".repeat(256));
  await page.goto("/");
  await expect(rows(page)).toHaveCount(5);
  await expect(page.getByText("Untitled Session")).toHaveCount(2);
  await shot("5-long-and-blank-titles");

  await page.setViewportSize({ width: 375, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await shot("6-phone");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot("7-phone-dark");
});
