import { createApiClient } from "../../src/lib/api/client";
import { createSession, deleteSession } from "../../src/lib/api/sessions";
import { API_URL, createLiveUser, expect, test, type LiveUser } from "./fixtures";

// E2-2 (#41) against the REAL backend, one screenshot per step.
const clientFor = (user: LiveUser) => createApiClient({ baseUrl: API_URL, getToken: () => user.token });

test("open a session: own, refreshed, not mine, deleted, unknown, broken link, long title, phone", async ({
  page,
  liveUser,
  shot,
}) => {
  const client = clientFor(liveUser);
  const heading = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });
  const backLink = page.getByRole("link", { name: "Back to dashboard" });

  const own = await createSession(client, { title: "Backend engineer at Acme" });
  await page.goto(`/sessions/${own.id}`);
  await expect(heading(own.title)).toBeVisible();
  await expect(page.getByText(/^In progress · \w{3} \d{1,2}, \d{4}$/)).toBeVisible();
  await expect(page).toHaveTitle(`${own.title} · InterviewForge`);
  await expect(backLink).toBeVisible();
  await shot("1-own-session");

  await page.reload();
  await expect(heading(own.title)).toBeVisible();
  await shot("2-after-refresh");

  await page.setViewportSize({ width: 375, height: 700 });
  await shot("3-phone");
  const long = await createSession(client, { title: "Interview".repeat(29).slice(0, 256) });
  await page.goto(`/sessions/${long.id}`);
  await expect(heading(long.title)).toBeVisible();
  await shot("4-long-title-phone");
  await page.setViewportSize({ width: 1280, height: 720 });
  await shot("5-long-title");

  const theirs = await createSession(clientFor(await createLiveUser()), { title: "Private to someone else" });
  await page.goto(`/sessions/${theirs.id}`);
  await expect(heading("You don't have access to this session")).toBeVisible();
  await expect(page.getByText(theirs.title)).toHaveCount(0);
  await expect(backLink).toBeVisible();
  await shot("6-someone-elses");

  await deleteSession(client, own.id);
  const missing = [
    ["7-deleted", own.id],
    ["8-unknown-id", crypto.randomUUID()],
    ["9-broken-link", "abc"],
  ];
  for (const [step, id] of missing) {
    await page.goto(`/sessions/${id}`);
    await expect(heading("Session not found")).toBeVisible();
    await expect(page.getByText(/uuid|valid|input/i)).toHaveCount(0);
    await shot(step);
  }

  await backLink.click();
  await expect(heading("Dashboard")).toBeVisible();
  await shot("10-back-to-dashboard");
});

test("signed out: goes to log in", async ({ page, shot }) => {
  const session = await createSession(clientFor(await createLiveUser()), { title: "Must not show" });
  await page.goto(`/sessions/${session.id}`);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(session.title)).toHaveCount(0);
  await shot("11-signed-out");
});
