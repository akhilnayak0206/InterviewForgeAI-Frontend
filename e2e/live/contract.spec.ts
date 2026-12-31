import { API_URL, expect, test } from "./fixtures";

// Checks docs/API.md against the REAL backend: a mismatch here means the docs (and the stubs) are wrong.
test("auth contract: signup, form-encoded login, me, sessions list", async ({ liveUser }) => {
  const auth = { Authorization: `Bearer ${liveUser.token}` };
  const me = await fetch(`${API_URL}/auth/me`, { headers: auth }).then((r) => r.json());
  expect(me.email).toBe(liveUser.email);

  const created = await fetch(`${API_URL}/sessions/`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ title: "Live contract check" }),
  });
  expect(created.status).toBe(201);
  const session = await created.json();
  expect(session.status).toBe("active"); // new sessions start active (verified live; docs earlier assumed draft)

  const list = await fetch(`${API_URL}/sessions/?page=1&page_size=20`, { headers: auth }).then((r) => r.json());
  expect(list.items.map((s: { id: string }) => s.id)).toContain(session.id);

  const dup = await fetch(`${API_URL}/auth/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: liveUser.email, password: "another-pass-123" }),
  });
  expect(dup.status).toBe(409);
});

test("browser is signed in and a real screenshot is saved", async ({ page, liveUser, shot }) => {
  void liveUser;
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toContainText("E2E Tester");
  await shot("home-signed-in");
});
