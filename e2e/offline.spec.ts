import { ME, expect, mockApi, test } from "./fixtures";

// Without a connection every action must say so right away. TanStack Query's default is to wait without a word, and to
// send the request later, when the connection is back. Documents, interview and chat have this test in their own files.
const LOST = /internet connection|check your connection/i;
const session = (n: number) => ({
  id: `s${n}`,
  user_id: "u1",
  title: `Session ${n}`,
  status: "active",
  summary: null,
  created_at: "2026-01-01T12:00:00Z",
  updated_at: "2026-01-01T12:00:00Z",
});

for (const { path, label } of [
  { path: "/login", label: "Log in" },
  { path: "/signup", label: "Sign up" },
]) {
  test(`${label}: says there is no connection, and is not sent later`, async ({ page, context }) => {
    await mockApi(page, {});
    let sent = 0;
    await page.route("**/api/v1/auth/*", (route) => (sent++, route.abort("internetdisconnected"))); // stubs answer even when offline
    await page.goto(path);
    await page.getByLabel("Email").fill("test@example.com");
    await page.getByLabel("Password").fill("Secret-pass-1");
    await context.setOffline(true);
    await page.getByRole("button", { name: label }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(LOST);
    await expect(page.getByRole("button", { name: label })).toBeEnabled();
    const before = sent;
    await context.setOffline(false);
    await page.waitForTimeout(500);
    expect(sent).toBe(before);
  });
}

test("Load more sessions: says there is no connection, and works again after it", async ({ page, context, signedIn }) => {
  await mockApi(page, {
    ...ME,
    "GET /sessions/": (route) => {
      const number = Number(new URL(route.request().url()).searchParams.get("page"));
      const items = Array.from({ length: number === 1 ? 20 : 5 }, (_, i) => session((number - 1) * 20 + i));
      return { json: { items, total: 25, page: number, page_size: 20 } };
    },
  });
  void signedIn;
  await page.goto("/");
  const rows = page.getByRole("list", { name: "Sessions" }).getByRole("listitem");
  await expect(rows).toHaveCount(20);
  await page.route("**/sessions/?page=2*", (route) => route.abort("internetdisconnected"));
  await context.setOffline(true);
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(LOST);
  await expect(rows).toHaveCount(20);
  await page.unroute("**/sessions/?page=2*");
  await context.setOffline(false);
  await page.getByRole("main").getByRole("button", { name: /Load more|Try again/ }).click();
  await expect(rows).toHaveCount(25);
});

test("New session: says there is no connection, keeps the title, and is not sent later", async ({ page, context, signedIn }) => {
  let sent = 0;
  await mockApi(page, { ...ME, "GET /sessions/": { json: { items: [], total: 0, page: 1, page_size: 20 } } });
  void signedIn;
  await page.goto("/");
  await page.getByRole("button", { name: "New session" }).first().click();
  await page.getByLabel("Title").fill("Backend engineer");
  await page.route("**/api/v1/sessions/", (route) => (sent++, route.abort("internetdisconnected")));
  await context.setOffline(true);
  await page.getByRole("button", { name: "Create session" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Could not create the session.");
  await expect(page.getByLabel("Title")).toHaveValue("Backend engineer");
  const before = sent;
  await context.setOffline(false);
  await page.waitForTimeout(500);
  expect(sent).toBe(before);
});
