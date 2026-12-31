import { API_URL, ME, expect, mockApi, sseBody, test } from "./fixtures";

test("mockApi stubs REST (with auth header + CORS) and SSE; shot saves a screenshot", async ({ page, shot }) => {
  await mockApi(page, {
    "GET /auth/me": { json: { id: "u1", email: "test@example.com", full_name: "Test User" } },
    "POST /sessions/s1/chat/stream": sseBody([
      { type: "token", content: "Hello " },
      { type: "token", content: "world" },
      { type: "done", message_id: "m1" },
    ]),
  });
  await page.goto("/");

  const result = await page.evaluate(async (api) => {
    const me = await fetch(`${api}/auth/me`, { headers: { Authorization: "Bearer test-token" } }).then((r) => r.json());
    const stream = await fetch(`${api}/sessions/s1/chat/stream`, { method: "POST" }).then((r) => r.text());
    const unstubbed = await fetch(`${api}/nope`).then((r) => r.status);
    return { me, stream, unstubbed };
  }, API_URL);

  expect(result.me.email).toBe("test@example.com");
  expect(result.stream).toBe(
    'data: {"type":"token","content":"Hello "}\n\ndata: {"type":"token","content":"world"}\n\ndata: {"type":"done","message_id":"m1"}\n\n',
  );
  expect(result.unstubbed).toBe(501);
  await shot("stubbed-api");
});

test("signedIn fixture sets the token before the page loads", async ({ page, signedIn }) => {
  void signedIn;
  await mockApi(page, ME);
  await page.goto("/");
  expect(await page.evaluate(() => localStorage.getItem("interviewforge.token"))).toBe("test-token");
});
