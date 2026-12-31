import type { Page, Route } from "@playwright/test";
import { API_URL, ME, TOKEN_KEY, USER, expect, mockApi, test, type MockResponse, type MockRoutes } from "./fixtures";

// E1-2 (#36): the sign-up form, and the automatic login after it.
const TOKEN = { json: { access_token: "new-token", token_type: "bearer" } };
const CREATED = { status: 201, json: USER };
const TAKEN = { status: 409, json: { detail: "User with this email already exists" } };
const DOWN = { status: 503, json: { detail: "Service unavailable" } };
const EMAIL = "test@example.com";
const PASSWORD = "long enough";
const CREATED_NOTICE = "Your account was created, but we could not log you in. Enter your password to continue.";

// Next keeps the page you left in the document, hidden.
const name = (page: Page) => page.getByLabel("Name (optional)").filter({ visible: true });
const email = (page: Page) => page.getByLabel("Email").filter({ visible: true });
const password = (page: Page) => page.getByLabel("Password").filter({ visible: true });
const button = (page: Page) => page.getByRole("button", { name: "Sign up" });
const loginButton = (page: Page) => page.getByRole("button", { name: "Log in" });
const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const alert = (page: Page) => page.getByRole("main").getByRole("alert");

type Answer = MockResponse | (() => MockResponse | Promise<MockResponse>);
const reply = (answer: Answer) => (typeof answer === "function" ? answer() : answer);

/** Opens /signup with a stubbed API and returns the bodies sent to signup and login. */
async function openSignup(page: Page, answers: { signup?: Answer; login?: Answer; others?: MockRoutes } = {}) {
  const sent = { signup: [] as unknown[], login: [] as Record<string, string>[] };
  await mockApi(page, {
    ...ME,
    "GET /sessions/": { json: { items: [], total: 0, page: 1, page_size: 20 } },
    ...answers.others,
    "POST /auth/signup": (route: Route) => {
      sent.signup.push(route.request().postDataJSON());
      return reply(answers.signup ?? CREATED);
    },
    "POST /auth/login": (route: Route) => {
      sent.login.push(Object.fromEntries(new URLSearchParams(route.request().postData() ?? "")));
      return reply(answers.login ?? TOKEN);
    },
  });
  await page.goto("/signup");
  await expect(button(page)).toBeVisible();
  return sent;
}

async function fillAndSubmit(page: Page, values: { email?: string; password?: string } = {}) {
  await email(page).fill(values.email ?? EMAIL);
  await password(page).fill(values.password ?? PASSWORD);
  await button(page).click();
}

test("signing up logs me in and opens the dashboard with my name", async ({ page }) => {
  const sent = await openSignup(page);
  await name(page).fill("  Test User ");
  await email(page).pressSequentially(" Test@Example.COM ");
  await password(page).fill("  spaces kept  ");
  await password(page).press("Enter");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(nav(page)).toContainText("Test User");
  expect(sent.signup).toEqual([{ email: EMAIL, password: "  spaces kept  ", full_name: "Test User" }]);
  expect(sent.login).toEqual([{ username: EMAIL, password: "  spaces kept  " }]);
});

test("without a name nothing is sent for it and the app shows my email", async ({ page }) => {
  const sent = await openSignup(page, { others: { "GET /auth/me": { json: { ...USER, full_name: null } } } });
  await name(page).fill("   ");
  await fillAndSubmit(page);
  await expect(nav(page)).toContainText(EMAIL);
  expect(sent.signup).toEqual([{ email: EMAIL, password: PASSWORD }]);
});

test("on a phone a long email does not squash the avatar", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const long = "a.very.long.address.for.a.phone@example.com";
  await openSignup(page, { others: { "GET /auth/me": { json: { ...USER, email: long, full_name: null } } } });
  await fillAndSubmit(page, { email: long });
  const avatar = (await nav(page).getByText("A", { exact: true }).boundingBox())!;
  expect(avatar.width).toBe(avatar.height);
});

test("an email that is already registered says so on the field and links to log in", async ({ page }) => {
  const sent = await openSignup(page, { signup: TAKEN });
  await fillAndSubmit(page, { email: "TEST@Example.com" });
  await expect(email(page)).toHaveAccessibleDescription("This email is already registered. Log in instead");
  await expect(email(page)).toBeFocused();
  await expect(alert(page)).toHaveCount(0);
  await expect(password(page)).toHaveValue(PASSWORD);
  expect(sent.signup).toEqual([{ email: EMAIL, password: PASSWORD }]);
  expect(sent.login).toHaveLength(0);
  await page.getByRole("link", { name: "Log in instead" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(CREATED_NOTICE)).toHaveCount(0);
});

test("empty, short and invalid fields each get a plain message, and nothing is sent", async ({ page }) => {
  const sent = await openSignup(page);
  await button(page).click();
  await expect(email(page)).toHaveAccessibleDescription("Enter your email.");
  await expect(password(page)).toHaveAccessibleDescription("At least 8 characters Enter a password.");
  await expect(name(page)).not.toHaveAttribute("aria-invalid");
  await expect(email(page)).toBeFocused();

  await fillAndSubmit(page, { email: "not-an-email", password: "1234567" });
  await expect(email(page)).toHaveAccessibleDescription("Enter a valid email, like name@example.com.");
  await expect(password(page)).toHaveAccessibleDescription("At least 8 characters This password is too short.");

  await email(page).fill(EMAIL);
  await expect(email(page)).not.toHaveAttribute("aria-invalid"); // gone once I type
  await button(page).click();
  await expect(password(page)).toBeFocused();
  expect(sent.signup).toHaveLength(0);
});

test("fields the backend rejects get our words, not its technical ones", async ({ page }) => {
  const detail = [
    { loc: ["body", "email"], type: "value_error", msg: "value is not a valid email address: special-use name" },
    { loc: ["body", "password"], type: "string_too_short", msg: "String should have at least 8 characters" },
  ];
  await openSignup(page, { signup: { status: 422, json: { detail } } });
  await fillAndSubmit(page, { email: "me@site.test" });
  await expect(email(page)).toHaveAccessibleDescription("Enter a valid email, like name@example.com.");
  await expect(password(page)).toHaveAccessibleDescription("At least 8 characters This password is too short.");
  await expect(page.getByText(/special-use|String should/)).toHaveCount(0);
  await expect(alert(page)).toHaveCount(0);
});

test("the password rule is visible and tied to the field before I submit", async ({ page }) => {
  await openSignup(page);
  await expect(page.getByText("At least 8 characters")).toBeVisible();
  await expect(password(page)).toHaveAccessibleDescription("At least 8 characters");
});

test("if the login after sign-up fails, I land on log in with my email filled in", async ({ page }) => {
  const logins: MockResponse[] = [DOWN, TOKEN];
  const sent = await openSignup(page, { login: () => logins.shift()! });
  // Visit log in first and leave something there: it must not survive.
  await page.getByRole("link", { name: "Log in" }).click();
  await expect(loginButton(page)).toBeVisible();
  await email(page).fill("other@example.com");
  await password(page).fill("other password");
  await page.getByRole("link", { name: "Sign up" }).click();
  await expect(button(page)).toBeVisible();

  await fillAndSubmit(page);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(CREATED_NOTICE)).toBeVisible();
  await expect(email(page)).toHaveValue(EMAIL);
  await expect(password(page)).toHaveValue("");
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state]));
  expect(stored).not.toContain(EMAIL);

  // Going back does not offer the same sign-up again.
  await page.goBack();
  await expect(button(page)).toBeEnabled();
  await expect(email(page)).toHaveValue("");
  await expect(password(page)).toHaveValue("");
  await page.goForward();

  await password(page).fill(PASSWORD);
  await loginButton(page).click();
  await expect(nav(page)).toContainText("Test User");
  expect(sent.signup).toHaveLength(1);

  // Logging in forgets it.
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(loginButton(page)).toBeVisible();
  await expect(email(page)).toHaveValue("");
  await expect(page.getByText(CREATED_NOTICE)).toBeHidden();
  expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_KEY)).toBeNull();
});

test("the button stays loading through sign-up and login, and a second press does nothing", async ({ page }) => {
  let releaseSignup = () => {};
  let releaseLogin = () => {};
  const signupHeld = new Promise<void>((resolve) => (releaseSignup = resolve));
  const loginHeld = new Promise<void>((resolve) => (releaseLogin = resolve));
  const sent = await openSignup(page, {
    signup: async () => (await signupHeld, CREATED),
    login: async () => (await loginHeld, DOWN),
  });
  await email(page).fill(EMAIL);
  await password(page).fill(PASSWORD);
  await button(page).dblclick();
  await expect(button(page)).toBeDisabled();
  await expect(button(page)).toHaveAttribute("aria-busy", "true");
  await password(page).press("Enter");
  releaseSignup();
  await expect.poll(() => sent.login.length).toBe(1);
  await expect(button(page)).toBeDisabled();
  await password(page).press("Enter");

  // Records the button if it is ever pressable again before /login shows.
  await page.evaluate(() => {
    new MutationObserver(() => {
      const submit = document.querySelector<HTMLButtonElement>("main button[type=submit]");
      if (location.pathname === "/signup" && submit?.checkVisibility() && !submit.disabled) document.body.dataset.pressable = "yes";
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
  });
  releaseLogin();
  await expect(page.getByText(CREATED_NOTICE)).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute("data-pressable");
  expect(sent.signup).toHaveLength(1);
  expect(sent.login).toHaveLength(1);
});

test("with the backend down I get a clear message and can retry without retyping", async ({ page }) => {
  await openSignup(page);
  let up = false;
  await page.route(`${API_URL}/auth/signup`, (route) => (up ? route.fallback() : route.abort()));
  await fillAndSubmit(page);
  await expect(alert(page)).toHaveText("Can't reach the server. Check your connection and try again.");
  up = true;
  await button(page).click();
  await expect(nav(page)).toContainText("Test User");
});

test("the page links to log in, and password managers can recognise the fields", async ({ page }) => {
  await openSignup(page);
  await expect(name(page)).toHaveAttribute("autocomplete", "name");
  await expect(email(page)).toHaveAttribute("autocomplete", "username");
  await expect(email(page)).toHaveAttribute("type", "email");
  await expect(password(page)).toHaveAttribute("autocomplete", "new-password");
  await expect(password(page)).toHaveAttribute("type", "password");
  await page.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("the form fits a phone in dark mode", async ({ page, shot }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 375, height: 700 });
  await openSignup(page, { signup: TAKEN, login: DOWN });
  await fillAndSubmit(page);
  await expect(page.getByRole("link", { name: "Log in instead" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await shot("phone-dark");
});
