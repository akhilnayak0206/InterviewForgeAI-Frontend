import type { Page } from "@playwright/test";
import type { InterviewRequest, InterviewState } from "../src/lib/api/types";
import { API_URL, ME, USER, expect, mockApi, sseBody, test, type MockResponse } from "./fixtures";

// E4-2 (#51): answer the questions and get the report.
const ID = "11111111-1111-4111-8111-111111111111";
const PATH = `/sessions/${ID}/interview`;
const ENDPOINT = `/sessions/${ID}/interview`;
const ANSWER = "I would read the slow query log, look at the plan with EXPLAIN and add an index.";
const FEEDBACK = "**Good start.** You named the right tools.\n\n- Say what an index costs";

const question = (n: number, overrides: Partial<InterviewState> = {}): InterviewState => ({
  status: "waiting_for_answer",
  is_complete: false,
  current_question: `Made-up question number ${n}?`,
  question_number: n,
  max_questions: 2,
  ...(n > 1 && { previous_feedback: FEEDBACK, previous_score: 64 }),
  ...overrides,
});
const COMPLETED: InterviewState = {
  status: "completed",
  is_complete: true,
  previous_feedback: "You explained the *trade-off* well.",
  previous_score: 90,
  final_report: "## Overall Performance\n\nYou explained **indexes** well.\n\n- Practise query plans",
  average_score: 77,
};
const INTERRUPTED: InterviewState = { status: "interrupted", is_complete: false };

const stage = (name: string) => ({ type: "stage", stage: name, data: {} });
const STAGES = ["__interrupt__", "wait_for_answer", "load_session", "retrieve_context"].map(stage);
const failed = sseBody([...STAGES, { type: "error", detail: "Workflow failed: BACKEND TEXT" }]);
const dropped = sseBody(STAGES);

type Server = { state: InterviewState; sent: InterviewRequest[] };
type Turn = (server: Server) => MockResponse | Promise<MockResponse>;

/** A turn that ends in `next`. */
const endsIn =
  (next: InterviewState): Turn =>
  (server) => {
    server.state = next;
    return sseBody([...STAGES, { ...next, type: "done", status: undefined }]);
  };

/** Opens the page. `turns` answer the POSTs in order; a POST without one fails the test by its 501. */
async function open(page: Page, state: InterviewState = question(1), turns: Turn[] = []) {
  const server: Server = { state, sent: [] };
  const session = () => ({
    id: ID,
    user_id: USER.id,
    title: "Backend engineer at Acme",
    status: server.state.is_complete ? "completed" : "active",
    summary: null,
    created_at: "2026-03-04T12:00:00Z",
    updated_at: "2026-03-04T12:00:00Z",
  });
  await mockApi(page, {
    ...ME,
    "POST /auth/login": { json: { access_token: "new-token", token_type: "bearer" } },
    "GET /sessions/": () => ({ json: { items: [session()], total: 1, page: 1, page_size: 20 } }),
    [`GET /sessions/${ID}`]: () => ({ json: session() }),
    [`DELETE /sessions/${ID}`]: () => ({ json: session() }),
    [`GET /sessions/${ID}/messages/`]: { json: { items: [], total: 0, page: 1, page_size: 50 } },
    "GET /documents/": { json: { items: [], total: 0, page: 1, page_size: 100 } },
    [`GET ${ENDPOINT}`]: () => ({ json: server.state }),
    [`POST ${ENDPOINT}`]: (route) => {
      server.sent.push(route.request().postDataJSON());
      return turns.shift()?.(server) ?? { status: 501 };
    },
  });
  await page.goto(PATH);
  return server;
}

/** Makes the page's interview POST a stream that the test feeds with `push` and that never ends by itself. */
async function holdStream(page: Page) {
  await page.addInitScript((url) => {
    const real = window.fetch;
    const holder = window as unknown as { push: (events: unknown[]) => void; posts: number };
    holder.posts = 0;
    window.fetch = (input, init) => {
      if (String(input) !== url || init?.method !== "POST") return real(input, init);
      holder.posts++;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          const encoder = new TextEncoder();
          holder.push = (events) =>
            events.forEach((event) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)));
          init.signal?.addEventListener("abort", () => controller.error(new DOMException("Aborted", "AbortError")));
        },
      });
      return Promise.resolve(new Response(body, { headers: { "content-type": "text/event-stream" } }));
    };
  }, `${API_URL}${ENDPOINT}`);
  return {
    push: (events: unknown[]) =>
      page.evaluate((list) => (window as unknown as { push: (events: unknown[]) => void }).push(list), events),
    posts: () => page.evaluate(() => (window as unknown as { posts: number }).posts),
  };
}

const main = (page: Page) => page.getByRole("main");
const alert = (page: Page) => main(page).getByRole("alert");
const answer = (page: Page) => page.getByLabel("Your answer", { exact: true });
const send = (page: Page) => page.getByRole("button", { name: "Send answer" });
const tryAgain = (page: Page) => page.getByRole("button", { name: "Try again" });
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 3, name, exact: true });
const feedback = (page: Page) => heading(page, "Feedback on your last answer");
const written = (page: Page, n = 1) =>
  main(page).locator("section section").filter({ has: heading(page, `Your answer to question ${n}`) });

/** Closes the page like a user does. True when the browser asked first; the page then stays open. */
async function warnsOnClose(page: Page) {
  let asked = false;
  page.once("dialog", (dialog) => {
    asked = dialog.type() === "beforeunload";
    return dialog.dismiss();
  });
  await page.close({ runBeforeUnload: true });
  await new Promise((resolve) => setTimeout(resolve, 500));
  return asked;
}

test.beforeEach(({ signedIn }) => void signedIn);

test("answer: graded step by step, then score, feedback and the next question", async ({ page, shot }) => {
  const stream = await holdStream(page);
  await open(page);
  await answer(page).fill(`  ${ANSWER}\n`);
  await send(page).dblclick();
  const status = page.getByRole("status");
  await expect(status.filter({ hasText: "Grading your answer…" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Interview", exact: true })).toBeFocused();
  await expect(answer(page)).toHaveValue(`  ${ANSWER}\n`);
  await expect(answer(page)).not.toBeEditable();
  await expect(send(page)).toBeDisabled();
  await expect(page.getByText("Made-up question number 1?")).toBeVisible();
  await shot("1-grading");
  await stream.push([...STAGES, stage("evaluate_answer")]);
  await expect(status.filter({ hasText: "Writing feedback…" })).toBeVisible();
  await stream.push([stage("generate_feedback")]);
  await expect(status.filter({ hasText: "Writing the next question…" })).toBeVisible();
  await stream.push([{ ...question(2), type: "done", status: undefined }]);
  await expect(page.getByText(/interrupt|evaluate/)).toHaveCount(0);
  expect(await stream.posts()).toBe(1);
});

test("after grading: focus on the feedback, its formatting, an empty box for the next question", async ({ page, shot }) => {
  const server = await open(page, question(1), [endsIn(question(2))]);
  await expect(feedback(page)).toHaveCount(0);
  await answer(page).fill(`  ${ANSWER}\n`);
  await send(page).click();
  await expect(heading(page, "Question 2 of 2")).toBeVisible();
  await expect(feedback(page)).toBeFocused();
  await expect(page.getByText("Score: 64 out of 100")).toBeVisible();
  await expect(main(page).getByRole("listitem")).toHaveText("Say what an index costs");
  await expect(page.getByText("**")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Your feedback and the next question are ready." })).toHaveCount(1);
  await expect(answer(page)).toHaveValue("");
  expect(server.sent).toEqual([{ answer: ANSWER }]);
  await shot("2-feedback");
  expect(await warnsOnClose(page)).toBe(false); // the answer is saved
});

for (const [name, value, message] of [
  ["empty", "", "Write your answer first."],
  ["blank", " \n ", "Write your answer first."],
  ["too long", "a".repeat(50_001), "Use 50,000 characters or fewer. This text has 50,001."],
] as const) {
  test(`${name} answer: told, and nothing is sent`, async ({ page, shot }) => {
    const server = await open(page);
    await answer(page).fill(value);
    await send(page).click();
    await expect(answer(page)).toHaveAccessibleDescription(message);
    await expect(answer(page)).toBeFocused();
    await expect(answer(page)).toHaveValue(value);
    if (name === "empty") await shot("empty-answer");
    await answer(page).fill(ANSWER);
    await expect(page.getByText(message)).toHaveCount(0);
    expect(server.sent).toEqual([]);
  });
}

test("last answer: its score and feedback, the average, the report, and Completed everywhere", async ({ page, shot }) => {
  await open(page, question(2), [endsIn(COMPLETED)]);
  await expect(page.getByText(/^In progress · /)).toBeVisible();
  await answer(page).fill(ANSWER);
  await send(page).click();
  await expect(feedback(page)).toBeFocused();
  await expect(page.getByText("Score: 90 out of 100")).toBeVisible();
  await expect(main(page).locator("em, i, [data-streamdown='emphasis']").filter({ hasText: "trade-off" })).toBeVisible();
  await expect(page.getByText("Average score: 77 out of 100")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Overall Performance" })).toBeVisible();
  await expect(answer(page)).toHaveCount(0);
  await expect(page.getByText(/^Completed · /)).toBeVisible();
  await shot("3-report");
  const [above, below] = await Promise.all([feedback(page).boundingBox(), heading(page, "Your report").boundingBox()]);
  expect(above!.y).toBeLessThan(below!.y);
  await page.getByRole("button", { name: "New session" }).click();
  await expect(page.getByRole("dialog", { name: "New session" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(main(page).getByText(/^Completed · /)).toBeVisible();
});

test("the dashboard seen before the interview ended shows Completed afterwards", async ({ page }) => {
  await open(page, question(2), [endsIn(COMPLETED)]);
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(main(page).getByText(/^In progress · /)).toBeVisible();
  await page.getByRole("link", { name: "Backend engineer at Acme" }).click();
  await answer(page).fill(ANSWER);
  await send(page).click();
  await expect(heading(page, "Your report")).toBeVisible();
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(main(page).getByText(/^Completed · /)).toBeVisible();
});

for (const [name, reply, message] of [
  ["grading fails", failed, "Something went wrong on our side."],
  ["the connection drops", dropped, "The connection was lost."],
] as const) {
  test(`${name}: message, the answer stays, Try again continues without sending it again`, async ({ page, shot }) => {
    const server = await open(page, question(1), [
      (s) => {
        s.state = INTERRUPTED;
        return reply;
      },
      endsIn(question(2)),
    ]);
    await answer(page).fill(ANSWER);
    await send(page).click();
    await expect(alert(page)).toContainText("Your interview was interrupted");
    await expect(alert(page)).toContainText(message);
    await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
    await expect(written(page)).toContainText(ANSWER);
    await expect(written(page)).toContainText("Made-up question number 1?");
    await shot(name.replaceAll(" ", "-"));
    await tryAgain(page).click();
    await expect(feedback(page)).toBeFocused();
    await expect(heading(page, "Question 2 of 2")).toBeVisible();
    await expect(written(page)).toHaveCount(0);
    await expect(alert(page)).toHaveCount(0);
    expect(server.sent).toEqual([{ answer: ANSWER }, {}]);
  });
}

test("the answer never arrived: it is still in the box and is sent again", async ({ page, shot }) => {
  const server = await open(page, question(1), [() => ({ status: 503, json: { detail: "BACKEND TEXT" } }), endsIn(question(2))]);
  await answer(page).fill(ANSWER);
  await send(page).click();
  await expect(alert(page)).toContainText("Your answer is not graded yet.");
  await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
  await expect(answer(page)).toHaveValue(ANSWER);
  await expect(answer(page)).toBeEditable();
  await shot("not-arrived");
  await answer(page).fill(`${ANSWER} Then I measure again.`);
  await tryAgain(page).click();
  await expect(heading(page, "Question 2 of 2")).toBeVisible();
  await expect(alert(page)).toHaveCount(0);
  expect(server.sent).toEqual([{ answer: ANSWER }, { answer: `${ANSWER} Then I measure again.` }]);
});

test("offline: a message right away, the text stays, closing still warns", async ({ page, context }) => {
  const server = await open(page);
  await answer(page).fill(ANSWER);
  await page.route(`**/api/v1${ENDPOINT}`, (route) => route.abort()); // stubs answer even when offline
  await context.setOffline(true);
  await send(page).click();
  await expect(alert(page)).toContainText("The connection was lost.");
  await expect(answer(page)).toHaveValue(ANSWER);
  expect(server.sent).toEqual([]);
  expect(await warnsOnClose(page)).toBe(true);
});

test("reload while a question is open: the question and the last feedback again, nothing sent", async ({ page }) => {
  const server = await open(page, question(2));
  await page.reload();
  await expect(page.getByText("Made-up question number 2?")).toBeVisible();
  await expect(feedback(page)).toBeVisible();
  await expect(page.getByText("Score: 64 out of 100")).toBeVisible();
  expect(server.sent).toEqual([]);
});

test("a long table in the feedback is shown completely", async ({ page, shot }) => {
  const rows = Array.from({ length: 15 }, (_, i) => `| Area ${i + 1} | Details |`).join("\n");
  await open(page, question(2, { previous_feedback: `| Area | Expected |\n| --- | --- |\n${rows}` }));
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(16);
  const hidden = await table.evaluate((el) => el.parentElement!.scrollHeight - el.parentElement!.clientHeight);
  expect(hidden).toBeLessThanOrEqual(1);
  await shot("long-table");
});

test("a score of 0 is shown", async ({ page }) => {
  await open(page, question(2, { previous_score: 0 }));
  await expect(page.getByText("Score: 0 out of 100")).toBeVisible();
});

test("closing or reloading warns only while there is an answer to lose", async ({ page }) => {
  await open(page);
  await answer(page).pressSequentially("x");
  await answer(page).fill("  ");
  expect(await warnsOnClose(page)).toBe(false);
});

test("closing warns while an answer is typed, also from the dashboard", async ({ page }) => {
  await open(page);
  await answer(page).fill(ANSWER);
  expect(await warnsOnClose(page)).toBe(true);
  await expect(answer(page)).toHaveValue(ANSWER);
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  expect(await warnsOnClose(page)).toBe(true);
});

test("moving around in the app never loses a typed answer", async ({ page, shot }) => {
  await open(page);
  await answer(page).fill(ANSWER);
  // More pages than Next.js keeps alive.
  for (const tab of ["Documents", "History"]) {
    await page.getByRole("link", { name: tab, exact: true }).click();
    await expect(page.getByRole("heading", { level: 2, name: tab })).toBeVisible();
  }
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.getByRole("link", { name: "Backend engineer at Acme" }).click();
  await expect(answer(page)).toBeVisible(); // Next.js keeps pages that were left in the DOM, hidden
  await expect(answer(page)).toHaveValue(ANSWER);
  await shot("kept-after-leaving");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.goForward();
  await expect(answer(page)).toBeVisible();
  await expect(answer(page)).toHaveValue(ANSWER);
});

test("the login expires while sending: the answer is there again after logging in", async ({ page }) => {
  let expired = true;
  await open(page, question(1), [endsIn(question(2))]);
  await answer(page).fill(ANSWER);
  await page.route(`**/api/v1${ENDPOINT}`, (route) =>
    expired ? route.fulfill({ status: 401, headers: { "access-control-allow-origin": "*" }, json: {} }) : route.fallback(),
  );
  await send(page).click();
  await expect(page).toHaveURL(/\/login\?reason=expired/);
  expired = false;
  await page.getByLabel("Email").fill("test@example.com");
  await page.getByLabel("Password", { exact: true }).fill("made-up-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.getByRole("link", { name: "Backend engineer at Acme" }).click();
  await expect(answer(page)).toBeVisible(); // Next.js keeps pages that were left in the DOM, hidden
  await expect(answer(page)).toHaveValue(ANSWER);
  await send(page).click();
  await expect(heading(page, "Question 2 of 2")).toBeVisible();
});

test("deleting the session ends the warning", async ({ page }) => {
  await open(page);
  await answer(page).fill(ANSWER);
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await page.getByRole("button", { name: /^Delete/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Delete/ }).click();
  await expect(page.getByText("Session deleted")).toBeVisible();
  expect(await warnsOnClose(page)).toBe(false);
});

test("answered in another window: the text is not sent for the next question, and can still be copied", async ({ page, shot }) => {
  const server = await open(page);
  await answer(page).fill(ANSWER);
  server.state = question(2);
  await send(page).click();
  await expect(heading(page, "Question 2 of 2")).toBeVisible();
  await expect(answer(page)).toHaveValue("");
  await expect(written(page)).toContainText("This question is already answered, maybe in another window.");
  await expect(written(page)).toContainText(ANSWER);
  expect(server.sent).toEqual([]);
  await shot("answered-elsewhere");
  await answer(page).fill("For question 2");
  await expect(written(page)).toContainText(ANSWER);
  await page.getByRole("button", { name: "Remove this text" }).click();
  await expect(written(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Interview", exact: true })).toBeFocused();
  await expect(answer(page)).toHaveValue("For question 2");
});

test("another window is grading: nothing is sent, and the next question appears when it is ready", async ({ page }) => {
  const server = await open(page);
  await answer(page).fill(ANSWER);
  server.state = INTERRUPTED;
  await send(page).click();
  await expect(alert(page)).toContainText("Your interview was interrupted");
  await expect(written(page)).toContainText(ANSWER);
  server.state = question(2);
  await expect(heading(page, "Question 2 of 2")).toBeVisible({ timeout: 10_000 });
  await expect(answer(page)).toHaveValue("");
  await expect(written(page)).toContainText(ANSWER);
  expect(server.sent).toEqual([]);
});

test("finished in another window: shows the report, keeps the text", async ({ page }) => {
  const server = await open(page, question(2));
  await answer(page).fill(ANSWER);
  server.state = COMPLETED;
  await send(page).click();
  await expect(heading(page, "Your report")).toBeVisible();
  await expect(written(page, 2)).toContainText(ANSWER);
  expect(server.sent).toEqual([]);
});

test("the connection drops after grading: shows the result, no error", async ({ page }) => {
  await open(page, question(1), [
    (s) => {
      s.state = question(2);
      return dropped;
    },
  ]);
  await answer(page).fill(ANSWER);
  await send(page).click();
  await expect(heading(page, "Question 2 of 2")).toBeVisible();
  await expect(alert(page)).toHaveCount(0);
  await expect(written(page)).toHaveCount(0);
});

test("opening another tab while grading stops it; coming back shows the answer and continues", async ({ page }) => {
  const stream = await holdStream(page);
  const server = await open(page);
  await answer(page).fill(ANSWER);
  await send(page).click();
  await expect(page.getByText("Grading your answer…")).toBeVisible();
  await stream.push(STAGES);
  server.state = INTERRUPTED;
  await page.getByRole("link", { name: "Documents", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Documents" })).toBeVisible();
  await page.getByRole("link", { name: "Interview", exact: true }).click();
  await expect(alert(page)).toContainText("Your interview was interrupted");
  await expect(written(page)).toContainText(ANSWER);
  await expect(answer(page)).toHaveCount(0);
});

test("keyboard only: from the answer to the feedback", async ({ page }) => {
  await open(page, question(1), [endsIn(question(2))]);
  await answer(page).focus();
  await page.keyboard.insertText(ANSWER);
  await page.keyboard.press("Tab");
  await expect(send(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(feedback(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(answer(page)).toBeFocused();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`phone width with very long words (${colorScheme})`, async ({ page, shot }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 375, height: 700 });
    const noOverflow = async () =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    const long = "W".repeat(200);
    const server = await open(page, question(1, { current_question: `A question ${long}?` }), [
      (s) => {
        s.state = INTERRUPTED;
        return failed;
      },
    ]);
    await answer(page).fill(`${ANSWER} ${long}`);
    await noOverflow();
    await send(page).click();
    await expect(written(page)).toBeVisible();
    await noOverflow();
    await shot(`phone-interrupted-${colorScheme}`);
    server.state = question(2, { previous_feedback: `${FEEDBACK}\n- ${ANSWER} ${long}`, previous_score: 100 });
    await tryAgain(page).waitFor();
    await expect(heading(page, "Question 2 of 2")).toBeVisible({ timeout: 10_000 });
    await noOverflow();
    await shot(`phone-feedback-${colorScheme}`);
    server.state = COMPLETED;
    await page.reload();
    await expect(heading(page, "Your report")).toBeVisible();
    await noOverflow();
    await shot(`phone-report-${colorScheme}`);
  });

  for (const width of [375, 1280]) {
    test(`lists: every line starts under the text, not under the marker (${width}px, ${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/kit");
      const lists = page.getByTestId("lists");
      await expect(lists.getByRole("listitem")).toHaveCount(6);
      // The left edge of every line of each item's own text.
      const lefts = await lists.getByRole("listitem").evaluateAll((items) =>
        items.map((item) => {
          const range = document.createRange();
          const nested = item.querySelector("ul, ol");
          range.selectNodeContents(item);
          if (nested) range.setEndBefore(nested);
          return [...range.getClientRects()].filter(({ width }) => width > 1).map(({ left }) => Math.round(left));
        }),
      );
      expect(lefts.filter((lines) => lines.length > 1)).toHaveLength(5);
      for (const lines of lefts) expect(new Set(lines).size).toBe(1);
      const [top, nested, numbered] = lefts.map(([left]) => left);
      expect(nested).toBeGreaterThan(top);
      expect(numbered).toBeGreaterThan(nested);
      await lists.scrollIntoViewIfNeeded();
      await lists.screenshot({ path: `test-results/interview-answer-lists-${width}-${colorScheme}.png` });
    });
  }
}
