import { createApiClient } from "../../src/lib/api/client";
import { interviewStreamTarget } from "../../src/lib/api/interview";
import { createMessage, listMessages } from "../../src/lib/api/messages";
import { createSession } from "../../src/lib/api/sessions";
import type { InterviewStreamEvent } from "../../src/lib/api/types";
import { createSseStream } from "../../src/lib/sseStream";
import { API_URL, expect, test } from "./fixtures";

// E6-1 (#49) against the REAL backend, one screenshot per step. Everything written here is made up.
const RESUME = `Sam Sample
Backend engineer

Experience
${Array.from({ length: 12 }, (_, i) => `- Project ${i + 1}: built an order service with Python, FastAPI and PostgreSQL.\n  Added tests, caching with Redis and a queue.`).join("\n")}

Skills
Python, FastAPI, PostgreSQL, Redis, Docker`;
const ANSWER = `I would start with an index on the column we filter by.

Then I would:
1. check the plan with EXPLAIN
2. cache the result in Redis for a minute`;
const REPORT = `# Interview report

## Strengths
- **Clear structure**: you named the steps in order
- Knows when to add an index

## Areas for improvement

| Topic | What was missing |
|---|---|
| Caching | When the cached result is cleared |
| Testing | How to prove that it got faster |

Try this first:

\`\`\`sql
EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 42;
\`\`\`

## Readiness
Almost ready. Practise explaining trade-offs.`;

test("a real interview: empty, then the transcript", async ({ page, liveUser, shot }) => {
  const client = createApiClient({ baseUrl: API_URL, getToken: () => liveUser.token });
  const session = await createSession(client, { title: "Backend engineer at Acme" });
  const items = page.getByRole("list", { name: "Messages" }).locator(":scope > li");

  await page.goto(`/sessions/${session.id}/history`);
  await expect(page.getByText("No messages yet")).toBeVisible();
  await shot("1-empty");

  // Goes on outside this page, like an interview in another browser tab.
  for (const body of [{ resume_text: RESUME, max_questions: 1 }, { answer: ANSWER }]) {
    const turn = await createSseStream<InterviewStreamEvent>(() => client).start(interviewStreamTarget(session.id, body));
    expect(turn.error).toBeNull();
  }

  await page.getByRole("link", { name: "Documents" }).click();
  await expect(page.getByText("No documents yet")).toBeVisible();
  await page.getByRole("link", { name: "History" }).click();
  await expect(items).toHaveCount(4);
  await expect(items).toContainText([/^You · .*Sam Sample/, /^Interviewer · /, /^You · .*I would start/, /^Interviewer · /]);
  const now = new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date());
  await expect(items.first()).toContainText(now);
  await expect(items.last().getByRole("heading").first()).toBeVisible();
  await shot("2-interview-transcript");
});

test("long resume and report, phone", async ({ page, liveUser, shot }) => {
  const client = createApiClient({ baseUrl: API_URL, getToken: () => liveUser.token });
  const session = await createSession(client, { title: "Backend engineer at Acme" });
  // Stored without an interview, so this costs no AI call.
  await createMessage(client, session.id, { role: "user", content: RESUME });
  await createMessage(client, session.id, { role: "assistant", content: "How would you speed up a slow query?" });
  await createMessage(client, session.id, { role: "user", content: ANSWER });
  await createMessage(client, session.id, { role: "assistant", content: REPORT });

  await page.goto(`/sessions/${session.id}/history`);
  await page.getByRole("button", { name: "Show all" }).click(); // only the resume has one
  await expect(page.getByRole("button", { name: "Show less" })).toBeVisible();
  await shot("3-resume-show-all");
  await page.getByRole("button", { name: "Show less" }).click();
  await shot("4-resume-shortened-report-whole");

  await page.setViewportSize({ width: 375, height: 700 });
  await shot("5-phone");
});

test("more than 50 messages: latest first, load earlier", async ({ page, liveUser }) => {
  const client = createApiClient({ baseUrl: API_URL, getToken: () => liveUser.token });
  const session = await createSession(client, { title: "Long practice session" });
  const add = (n: number) =>
    createMessage(client, session.id, { role: n % 2 ? "assistant" : "user", content: `Message ${n}.` });
  for (let n = 1; n <= 56; n++) await add(n);
  const newest = await listMessages(client, session.id);
  expect(newest).toMatchObject({ total: 56, page: 1, page_size: 50 });
  expect(newest.items.map(({ content }) => content).slice(0, 2)).toEqual(["Message 56.", "Message 55."]);

  const items = page.getByRole("list", { name: "Messages" }).locator(":scope > li");
  // Only what is on the screen, to show that the reading position stays.
  const shotScreen = (step: string) => page.screenshot({ path: `test-results/live-history-${step}.png` });
  const first = page.getByText("Message 7.", { exact: true });
  const top = async () => (await first.boundingBox())!.y;

  await page.goto(`/sessions/${session.id}/history`);
  await expect(items).toHaveCount(50);
  await expect(items.first()).toContainText("Message 7.");
  await expect(items.last()).toContainText("Message 56.");
  await shotScreen("6-latest-50");

  await add(57); // pushes message 7 to the next page: it must not show twice
  const before = await top();
  await page.getByRole("button", { name: "Load earlier" }).click();
  await expect(items).toHaveCount(56);
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
  await shotScreen("7-earlier-loaded-same-position");

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(items.first()).toContainText("Message 1.");
  await expect(page.getByRole("button", { name: "Load earlier" })).toHaveCount(0);
  await shotScreen("8-the-beginning");

  await page.reload();
  await expect(items.last()).toContainText("Message 57.");
  await expect(items).toHaveCount(50);
});
