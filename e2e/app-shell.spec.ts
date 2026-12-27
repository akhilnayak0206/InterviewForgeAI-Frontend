import { ME, expect, mockApi, test } from "./fixtures";

// T2 (#13): route groups, nav only inside (app), no boilerplate, 404 page.

test("/ renders the dashboard placeholder inside the (app) layout with nav", async ({ page, signedIn, shot }) => {
  void signedIn;
  await mockApi(page, ME);
  await page.goto("/");
  await expect(page).toHaveTitle(/InterviewForge/);
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("link", { name: "InterviewForge" })).toHaveAttribute("href", "/");
  await shot("dashboard");
});

test("/login renders a centred card in the (auth) layout with no nav", async ({ page, shot }) => {
  await page.goto("/login");
  await expect(page).toHaveTitle(/InterviewForge/);
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await shot("login");
});

test("/signup renders a centred card in the (auth) layout with no nav", async ({ page, shot }) => {
  await page.goto("/signup");
  await expect(page).toHaveTitle(/InterviewForge/);
  await expect(page.getByRole("heading", { name: "Sign up" })).toBeVisible();
  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await shot("signup");
});

test("no default Next.js boilerplate is left on any route", async ({ page, signedIn }) => {
  void signedIn;
  await mockApi(page, ME);
  for (const path of ["/", "/login", "/signup"]) {
    await page.goto(path);
    await expect(page.getByText("To get started")).toHaveCount(0);
    await expect(page.getByText("Create Next App")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Deploy Now" })).toHaveCount(0);
    await expect(page).not.toHaveTitle(/Create Next App/);
  }
});

test("unknown URLs show the 404 page with a link home and no nav", async ({ page, signedIn, shot }) => {
  void signedIn;
  await mockApi(page, ME);
  const response = await page.goto("/does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page).toHaveURL(/\/$/);
  await shot("not-found");
});
