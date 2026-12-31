import { ME, TOKEN_KEY, expect, mockApi, test, type MockResponse } from "./fixtures";

// T7 (#18): token store, route guard, 401 handling, logout.
const token = (page: import("@playwright/test").Page) => page.evaluate((key) => localStorage.getItem(key), TOKEN_KEY);
/** Stores a token once the app has started signed out. Any earlier and /login itself would use it. */
async function storeToken(page: import("@playwright/test").Page, value: string) {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await page.evaluate(([key, v]) => localStorage.setItem(key, v), [TOKEN_KEY, value]);
}
const unauthorized: MockResponse = { status: 401, json: { detail: "Could not validate credentials" } };

test("a signed-out visit to / redirects to /login without calling the API", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => r.url().includes("/api/v1/") && calls.push(r.url()));
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await expect(page.getByText("Your session expired")).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("with a token, / renders and the nav shows the user's name", async ({ page, signedIn }) => {
  void signedIn;
  await mockApi(page, ME);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toContainText("Test User");
});

test("nothing from the page shows while the user is loading", async ({ page, signedIn, shot }) => {
  void signedIn;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await mockApi(page, { "GET /auth/me": async () => (await held, { json: { email: "no-name@example.com", full_name: null } }) });
  await page.goto("/");
  await expect(page.getByText("Loading…")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toHaveCount(0);
  await shot("loading");
  release();
  await expect(page.getByRole("navigation", { name: "Main" })).toContainText("no-name@example.com"); // no name: email
});

test("a 401 clears the token and lands on /login?reason=expired", async ({ page }) => {
  await mockApi(page, { "GET /auth/me": unauthorized });
  await storeToken(page, "stale"); // not via addInitScript: it would come back
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?reason=expired$/);
  await expect(page.getByText("Your session expired")).toBeVisible();
  expect(await token(page)).toBeNull();
});

test("logout clears the token, and Back does not reveal the page", async ({ page }) => {
  await mockApi(page, ME);
  await storeToken(page, "test-token");
  await page.goto("/");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await token(page)).toBeNull();
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toHaveCount(0);
});

test("logging out in one tab signs out the other", async ({ page, context }) => {
  await mockApi(page, ME);
  await storeToken(page, "test-token");
  const other = await context.newPage();
  await mockApi(other, ME);
  await Promise.all([page.goto("/"), other.goto("/")]);
  await expect(other.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(other).toHaveURL(/\/login$/);
});

test("a server failure keeps the user signed in and offers a retry", async ({ page, signedIn, shot }) => {
  void signedIn;
  let up = false;
  await mockApi(page, { "GET /auth/me": () => (up ? ME["GET /auth/me"] as MockResponse : { status: 503, json: { detail: "Service unavailable" } }) });
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "Could not load your account." })).toBeVisible();
  expect(await token(page)).toBe("test-token");
  await shot("backend-down");
  up = true;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});
