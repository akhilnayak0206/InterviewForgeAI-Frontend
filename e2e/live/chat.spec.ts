import type { Page } from "@playwright/test";
import { createApiClient } from "../../src/lib/api/client";
import { chatStreamTarget } from "../../src/lib/api/chat";
import { getInterview, interviewStreamTarget } from "../../src/lib/api/interview";
import { createMessage, listMessages } from "../../src/lib/api/messages";
import { createSession } from "../../src/lib/api/sessions";
import type { ChatStreamEvent, InterviewStreamEvent } from "../../src/lib/api/types";
import { createSseStream } from "../../src/lib/sseStream";
import { API_URL, expect, test } from "./fixtures";

// E5-1 (#52) against the REAL backend, one screenshot per step. The tests marked "AI" use it for seven short chat
// messages and one interview. The provider allows few requests a day, so run the others with: chat -g "without AI"
const RESUME = "Made-up resume: backend engineer, five years of Python, FastAPI, PostgreSQL and Redis.";
const slow = { timeout: 60_000 };

/** Clicks as soon as a few words of the next reply are there. From outside the page it would often be too late. */
const clickOnceWriting = (page: Page, selector: string) =>
  page.evaluate((target) => {
    const before = document.querySelectorAll("ol > li").length;
    const timer = setInterval(() => {
      const list = document.querySelectorAll("ol > li");
      const text = list[list.length - 1]?.querySelector(".streaming-text")?.textContent ?? "";
      if (list.length <= before || text.length < 20) return;
      clearInterval(timer);
      document.querySelector<HTMLElement>(target)!.click();
    }, 10);
  }, selector);

/** The real reply, one word at a time. A fast model is often done before the page can be left halfway. */
const slowReplies = (page: Page) =>
  page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = async (...args) => {
      const response = await original(...args);
      if (!response.url.endsWith("/chat/stream") || !response.body) return response;
      const slowly = new TransformStream<string, string>({
        async transform(chunk, controller) {
          for (const event of chunk.split(/(?<=\n\n)/)) {
            controller.enqueue(event);
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
        },
      });
      const body = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(slowly).pipeThrough(new TextEncoderStream());
      return new Response(body, response);
    };
  });

test("AI: chat, stop, and chat around an interview", async ({ page, liveUser, shot }) => {
  const client = createApiClient({ baseUrl: API_URL, getToken: () => liveUser.token });
  const session = await createSession(client, { title: "Backend engineer at Acme" });
  const items = page.getByRole("list", { name: "Messages" }).locator(":scope > li");
  const field = page.getByLabel("Your message");
  const stop = page.getByRole("button", { name: "Stop" });
  const stored = async () => (await listMessages(client, session.id)).items.reverse();
  const roles = async () => (await stored()).map(({ role }) => role);
  const turn = async (body: object) => {
    const result = await createSseStream<InterviewStreamEvent>(() => client).start(interviewStreamTarget(session.id, body));
    expect(result.error).toBeNull();
  };

  await page.goto(`/sessions/${session.id}/chat`);
  await expect(page.getByText("Talk to the interviewer")).toBeVisible();
  await shot("01-empty");
  await page.getByRole("button", { name: "Start with an easy question." }).click();
  await field.press("End");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Keep it to one short sentence.");
  await shot("02-typed");

  await page.keyboard.press("Enter");
  await expect(items).toHaveCount(2);
  await shot("03-sent");
  await expect(stop).toHaveCount(0, slow);
  await expect.poll(roles).toEqual(["user", "assistant"]);
  await shot("04-finished");
  const first = await items.last().innerText();

  await field.fill("Explain database indexes to me in at least 800 words.");
  await clickOnceWriting(page, "form button:not([type=submit])");
  await field.press("Enter");
  await expect(stop).toBeVisible();
  await expect(stop).toHaveCount(0, slow);
  const atStop = (await items.last().locator(".streaming-text").innerText()).length;
  await expect(page.getByText("Stopped here.")).toBeVisible();
  await shot("05-stopped");
  await expect.poll(roles).toEqual(["user", "assistant", "user", "assistant"]);
  await page.waitForTimeout(3000);
  const part = (await stored()).at(-1)!.content;
  console.log(`stopped: ${atStop} characters on the screen, ${part.length} saved`);
  expect(part.length).toBeLessThan(atStop + 1000); // the server stopped too: 800 words are about 5000 characters

  await page.reload();
  await expect(items).toHaveCount(4);
  expect(await items.nth(1).innerText()).toBe(first);
  await expect(page.getByText("Stopped here.")).toHaveCount(0);
  await shot("06-after-reload");

  // An interview after the chat, and a chat message in the middle of it.
  expect((await getInterview(client, session.id)).status).toBe("not_started");
  await turn({ resume_text: RESUME, max_questions: 1 });
  const asked = await getInterview(client, session.id);
  expect(asked.status).toBe("waiting_for_answer");
  await page.reload();
  await expect(items).toHaveCount(6);
  await field.fill("Give me one short hint for that question.");
  await field.press("Enter");
  await expect(items).toHaveCount(8);
  await expect(stop).toHaveCount(0, slow);
  await shot("07-hint-during-interview");
  expect(await getInterview(client, session.id)).toMatchObject({
    status: "waiting_for_answer",
    current_question: asked.current_question,
  });

  await turn({ answer: "I would read the query plan with EXPLAIN and add an index." });
  expect((await getInterview(client, session.id)).status).toBe("completed");
  await page.reload();
  await expect(items).toHaveCount(10);
  await field.fill("In one sentence: what should I improve after this interview?");
  await field.press("Enter");
  await expect(items).toHaveCount(12);
  await expect(stop).toHaveCount(0, slow);
  await shot("08-after-interview");
  expect((await getInterview(client, session.id)).status).toBe("completed");

  await page.setViewportSize({ width: 375, height: 700 });
  await page.reload();
  await expect(items).toHaveCount(12);
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/live-chat-09-phone-opens-at-latest.png" });
});

test("AI: lost connection, leaving the tab, and what the server keeps", async ({ page, context, liveUser, shot }) => {
  const client = createApiClient({ baseUrl: API_URL, getToken: () => liveUser.token });
  const session = await createSession(client, { title: "Data engineer at a bank" });
  const items = page.getByRole("list", { name: "Messages" }).locator(":scope > li");
  const field = page.getByLabel("Your message");
  const stored = async (id = session.id) => (await listMessages(client, id)).items.reverse();

  await slowReplies(page);
  await page.goto(`/sessions/${session.id}/chat`);
  await expect(page.getByText("Talk to the interviewer")).toBeVisible();
  await context.setOffline(true);
  await field.fill("What is a data warehouse? One short sentence.");
  await field.press("Enter");
  await expect(page.getByText("No reply. The connection was lost.")).toBeVisible();
  await shot("10-offline");
  await context.setOffline(false);
  await page.getByRole("button", { name: "Send again" }).click();
  await expect(items.last()).toContainText(/^Interviewer/);
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0, slow);
  await expect(items).toHaveCount(2);
  await shot("11-sent-again");
  expect(await stored()).toHaveLength(2);

  await field.fill("Ask me a coding question about data pipelines, with example input and output.");
  await clickOnceWriting(page, "a[href$='/history']");
  await field.press("Enter");
  await expect(page.getByRole("heading", { level: 2, name: "History" })).toBeVisible(slow);
  await page.waitForTimeout(3000);
  await page.getByRole("link", { name: "Chat" }).click();
  await expect(page.getByText("Stopped here.")).toBeVisible();
  await expect(items).toHaveCount(4);
  await shot("12-left-and-came-back");
  expect((await stored()).map(({ role }) => role)).toEqual(["user", "assistant", "user", "assistant"]);

  // Cut off before the first word: the question is kept, and at most a few words of the reply.
  const other = await createSession(client, { title: "Cut off early" });
  const stream = createSseStream<ChatStreamEvent>(() => client);
  const ended = stream.start(chatStreamTarget(other.id, "Say hello."));
  await expect.poll(async () => (await stored(other.id)).length, { intervals: [20] }).toBeGreaterThan(0);
  stream.abort();
  await ended;
  await page.waitForTimeout(3000);
  console.log("cut off early:", (await stored(other.id)).map(({ role, content }) => `${role}: ${content}`));
});

test("without AI: empty, typed, offline, a long conversation, phone", async ({ page, context, liveUser, shot }) => {
  const client = createApiClient({ baseUrl: API_URL, getToken: () => liveUser.token });
  const session = await createSession(client, { title: "Backend engineer at Acme" });
  const items = page.getByRole("list", { name: "Messages" }).locator(":scope > li");
  const field = page.getByLabel("Your message");
  const shotScreen = (step: string) => page.screenshot({ path: `test-results/live-chat-${step}.png` });

  await page.goto(`/sessions/${session.id}/chat`);
  await expect(page.getByText("Talk to the interviewer")).toBeVisible();
  await shot("a1-empty");
  await page.getByRole("button", { name: "Start with an easy question." }).click();
  await shot("a2-typed");
  await context.setOffline(true);
  await field.press("Enter");
  await expect(page.getByText("No reply. The connection was lost.")).toBeVisible();
  await shot("a3-offline");
  await context.setOffline(false);
  expect((await listMessages(client, session.id)).total).toBe(0); // it never reached the server
  await page.reload();
  await expect(page.getByText("Talk to the interviewer")).toBeVisible();

  // The limit is the server's, checked before anything is saved or sent to the AI.
  const tooLong = await createSseStream<ChatStreamEvent>(() => client).start(chatStreamTarget(session.id, "a".repeat(50_001)));
  expect(tooLong.error?.status).toBe(422);
  expect((await listMessages(client, session.id)).total).toBe(0);
  await field.fill("a".repeat(50_001));
  await expect(page.getByText("Use 50,000 characters or fewer.")).toBeVisible();
  await shotScreen("a4-too-long");

  for (let n = 1; n <= 28; n++) {
    await createMessage(client, session.id, { role: "user", content: `Made-up answer ${n}.` });
    await createMessage(client, session.id, { role: "assistant", content: `Good. **Question ${n + 1}:** what is step ${n + 1}?` });
  }
  await page.reload();
  await expect(items).toHaveCount(50);
  await expect(items.last()).toContainText("Question 29:");
  await expect(items.last()).toBeInViewport();
  await shotScreen("a5-opens-at-latest");
  await page.getByRole("button", { name: "Load earlier" }).click();
  await expect(items).toHaveCount(56);
  await shotScreen("a6-earlier-loaded");
  await page.setViewportSize({ width: 375, height: 700 });
  await page.reload();
  await expect(items.last()).toBeInViewport();
  await shotScreen("a7-phone");
});
