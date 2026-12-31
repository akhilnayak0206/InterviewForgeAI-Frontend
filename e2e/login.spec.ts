import type { Page, Route } from "@playwright/test";
import { API_URL, ME, TOKEN_KEY, USER, expect, mockApi, test, type MockRoutes } from "./fixtures";

// E1-1 (#35): the log in form, and signed-in visitors kept out of /login and /signup.
const LOGIN = "POST /auth/login";
const TOKEN = { json: { access_token: "new-token", token_type: "bearer" } };
const WRONG = { status: 401, json: { detail: "Incorrect email or password." } };

const email = (page: Page) => page.getByLabel("Email");
const password = (page: Page) => page.getByLabel("Password");
const button = (page: Page) => page.getByRole("button", { name: "Log in" });
const dashboard = (page: Page) => page.getByRole("heading", { name: "Dashboard" });
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const token = (page: Page) => page.evaluate((key) => localStorage.getItem(key), TOKEN_KEY);

/** A request that hangs until `release()`. */
function gate() {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  return { held, release: () => release() };
}

/** Opens /login with a stubbed API and returns the bodies sent to the login endpoint. */
async function openLogin(page: Page, answer: MockRoutes[string] = TOKEN, others: MockRoutes = ME) {
  const sent: URLSearchParams[] = [];
  await mockApi(page, {
    ...others,
    [LOGIN]: (route: Route) => {
      sent.push(new URLSearchParams(route.request().postData() ?? ""));
      return typeof answer === "function" ? answer(route) : answer;
    },
  });
  await page.goto("/login");
  await expect(button(page)).toBeVisible();
  return sent;
}

for (const how of ["button", "Enter"] as const) {
  test(`correct details, sent with ${how}, open the dashboard with my name`, async ({ page }) => {
    const sent = await openLogin(page);
    await email(page).fill("test@example.com");
    await password(page).fill(" Secret pass ");
    if (how === "button") await button(page).click();
    else await password(page).press("Enter");
    await expect(page).toHaveURL(/\/$/);
    await expect(dashboard(page)).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toContainText(USER.full_name);
    expect(await token(page)).toBe("new-token");
    // The password goes out exactly as typed.
    expect(sent.map((body) => Object.fromEntries(body))).toEqual([
      { username: "test@example.com", password: " Secret pass " },
    ]);
  });
}

test("a wrong password shows the message, keeps what I typed, and is not a session expiry", async ({ page }) => {
  const answers = [WRONG, TOKEN];
  await openLogin(page, () => answers.shift()!);
  await email(page).fill("test@example.com");
  await password(page).fill("wrong");
  await button(page).click();
  await expect(alert(page)).toHaveText("Incorrect email or password.");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("Your session expired")).toHaveCount(0);
  await expect(email(page)).toHaveValue("test@example.com");
  await expect(password(page)).toHaveValue("wrong");
  expect(await token(page)).toBeNull();

  await password(page).fill("right");
  await button(page).click();
  await expect(dashboard(page)).toBeVisible();
});

test("each empty field has its own message, focus goes to the first, and nothing is sent", async ({ page }) => {
  const sent = await openLogin(page);
  await button(page).click();
  await expect(email(page)).toHaveAccessibleDescription("Enter your email.");
  await expect(password(page)).toHaveAccessibleDescription("Enter your password.");
  await expect(email(page)).toBeFocused();

  await email(page).pressSequentially("test@example.com");
  await expect(page.getByText("Enter your email.")).toHaveCount(0); // gone once I type, without moving me away
  await expect(email(page)).toBeFocused();
  await button(page).click();
  await expect(password(page)).toBeFocused();

  await email(page).fill("   ");
  await password(page).fill("secret");
  await button(page).click();
  await expect(email(page)).toHaveAccessibleDescription("Enter your email.");
  await expect(page.getByText("Enter your password.")).toHaveCount(0);
  expect(sent).toHaveLength(0);
});

test("the email is sent trimmed and in lowercase", async ({ page }) => {
  const sent = await openLogin(page);
  await email(page).pressSequentially("  Test@Example.COM ");
  await password(page).fill("secret");
  await button(page).click();
  await expect(dashboard(page)).toBeVisible();
  expect(sent.map((body) => body.get("username"))).toEqual(["test@example.com"]);
});

test("while the request runs the button is loading and a second press does nothing", async ({ page }) => {
  const { held, release } = gate();
  const sent = await openLogin(page, async () => (await held, TOKEN));
  await email(page).fill("test@example.com");
  await password(page).fill("secret");
  await button(page).dblclick();
  await expect(button(page)).toBeDisabled();
  await expect(button(page)).toHaveAttribute("aria-busy", "true");
  await password(page).press("Enter");
  release();
  await expect(dashboard(page)).toBeVisible();
  expect(sent).toHaveLength(1);
});

test("with the backend down I get a clear message and can retry without retyping", async ({ page }) => {
  await openLogin(page);
  let up = false;
  await page.route(`${API_URL}/auth/login`, (route) => (up ? route.fallback() : route.abort()));
  await email(page).fill("test@example.com");
  await password(page).fill("secret");
  await button(page).click();
  await expect(alert(page)).toHaveText("Can't reach the server. Check your connection and try again.");
  up = true;
  await button(page).click();
  await expect(dashboard(page)).toBeVisible();
});

test("the expired notice shows above the form, and is gone after a normal logout", async ({ page }) => {
  await openLogin(page);
  await page.goto("/login?reason=expired");
  const notice = page.getByText("Your session expired. Log in again to continue.");
  await expect(notice).toBeVisible();
  expect((await notice.boundingBox())!.y).toBeLessThan((await email(page).boundingBox())!.y);

  await email(page).fill("test@example.com");
  await password(page).fill("secret");
  await button(page).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(notice).toBeHidden();
  await expect(email(page)).toHaveValue("");
  await expect(password(page)).toHaveValue("");
});

for (const path of ["/login", "/signup"]) {
  test(`signed in, ${path} goes to the dashboard without showing its page`, async ({ page, signedIn }) => {
    void signedIn;
    const { held, release } = gate();
    await mockApi(page, { "GET /auth/me": async () => (await held, { json: USER }) });
    // Records the page's own heading if it is ever in the document, even for one frame.
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.querySelector("main h1")?.textContent?.match(/Log in|Sign up/)) document.title = "FLASHED";
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto(path);
    await expect(page.getByText("Loading…")).toBeVisible();
    await expect(page).not.toHaveTitle("FLASHED");
    release();
    await expect(dashboard(page)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await expect(page).not.toHaveTitle("FLASHED");
  });
}

test("signed in with the backend down, /login offers retry and log out instead of trapping me", async ({ page }) => {
  await openLogin(page, TOKEN, { "GET /auth/me": { status: 503, json: { detail: "Service unavailable" } } });
  await page.evaluate((key) => localStorage.setItem(key, "test-token"), TOKEN_KEY);
  await page.goto("/login");
  await expect(alert(page)).toContainText("Could not load your account.");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(button(page)).toBeVisible();
});

test("opening /login with an expired token shows the notice and the form", async ({ page }) => {
  await openLogin(page, TOKEN, { "GET /auth/me": { status: 401, json: { detail: "Could not validate credentials" } } });
  await page.evaluate((key) => localStorage.setItem(key, "stale"), TOKEN_KEY);
  await page.goto("/login");
  await expect(page.getByText("Your session expired")).toBeVisible();
  await expect(button(page)).toBeVisible();
});

test("the page links to sign up, and password managers can recognise the fields", async ({ page }) => {
  await openLogin(page);
  await expect(email(page)).toHaveAttribute("autocomplete", "username");
  await expect(email(page)).toHaveAttribute("type", "email");
  await expect(password(page)).toHaveAttribute("autocomplete", "current-password");
  await expect(password(page)).toHaveAttribute("type", "password");
  await page.getByRole("link", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/signup$/);
});

test("the form fits a phone in dark mode", async ({ page, shot }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 375, height: 700 });
  await openLogin(page, WRONG);
  await email(page).fill("test@example.com");
  await password(page).fill("wrong");
  await button(page).click();
  await expect(alert(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await shot("phone-dark");
});
