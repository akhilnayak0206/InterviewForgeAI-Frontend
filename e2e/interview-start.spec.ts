import type { Page } from "@playwright/test";
import type { Document, InterviewRequest, InterviewState } from "../src/lib/api/types";
import { API_URL, ME, USER, expect, mockApi, sseBody, test, type MockResponse } from "./fixtures";

// E4-1 (#50): start an interview.
const ID = "11111111-1111-4111-8111-111111111111";
const PATH = `/sessions/${ID}/interview`;
const ENDPOINT = `/sessions/${ID}/interview`;
const RESUME = "Made-up resume: backend engineer, five years of Python, FastAPI and PostgreSQL.";
const QUESTION = "How would you find a slow query in PostgreSQL?";

const NOT_STARTED: InterviewState = { status: "not_started", is_complete: false };
const INTERRUPTED: InterviewState = { status: "interrupted", is_complete: false };
const waiting = (max = 5, question = QUESTION): InterviewState => ({
  status: "waiting_for_answer",
  is_complete: false,
  current_question: question,
  question_number: 1,
  max_questions: max,
});
const COMPLETED: InterviewState = {
  status: "completed",
  is_complete: true,
  previous_feedback: "Good answer.",
  previous_score: 72,
  final_report: "## Overall Performance\n\nYou explained **indexes** well.\n\n- Practise query plans",
  average_score: 72,
};

const stage = (name: string) => ({ type: "stage", stage: name, data: {} });
const FIRST_STAGES = ["load_session", "retrieve_context", "analyze_resume"].map(stage);
const failed = sseBody([...FIRST_STAGES, { type: "error", detail: "Workflow failed: BACKEND TEXT" }]);
const dropped = sseBody(FIRST_STAGES);

const doc = (n: number, overrides: Partial<Document> = {}): Document => ({
  id: `d${n}`,
  user_id: USER.id,
  session_id: ID,
  document_type: "resume",
  original_filename: `resume-${n}.pdf`,
  mime_type: "application/pdf",
  file_size: 2048,
  status: "indexed",
  page_count: 1,
  error_message: null,
  created_at: "2026-03-04T12:00:00Z",
  updated_at: "2026-03-04T12:00:00Z",
  ...overrides,
});
const textOf = (n: number) => `Text of made-up resume ${n}: backend engineer with Python and PostgreSQL.`;

type Server = {
  /** What GET answers. Tests change it to move the interview on. */
  state: InterviewState;
  /** Bodies of every POST. */
  sent: InterviewRequest[];
  gets: number;
  sessionLoads: number;
};

/** Opens the page. `turns` answer the POSTs in order; without one, a POST ends in the first question. */
async function open(
  page: Page,
  state: InterviewState = NOT_STARTED,
  documents: Document[] = [],
  turns: Array<(server: Server) => MockResponse | Promise<MockResponse>> = [],
) {
  const server: Server = { state, sent: [], gets: 0, sessionLoads: 0 };
  await mockApi(page, {
    ...ME,
    "GET /sessions/": { json: { items: [], total: 0, page: 1, page_size: 20 } },
    [`GET /sessions/${ID}`]: () => {
      server.sessionLoads++;
      return {
        json: {
          id: ID,
          user_id: USER.id,
          title: "Backend engineer at Acme",
          status: server.state.is_complete ? "completed" : "active",
          summary: null,
          created_at: "2026-03-04T12:00:00Z",
          updated_at: "2026-03-04T12:00:00Z",
        },
      };
    },
    "GET /documents/": { json: { items: documents, total: documents.length, page: 1, page_size: 100 } },
    ...Object.fromEntries(
      documents.map((item) => [
        `GET /documents/${item.id}`,
        { json: { ...item, extracted_text: textOf(Number(item.id.slice(1))) } },
      ]),
    ),
    [`GET ${ENDPOINT}`]: () => {
      server.gets++;
      return { json: server.state };
    },
    [`POST ${ENDPOINT}`]: (route) => {
      const body: InterviewRequest = route.request().postDataJSON();
      server.sent.push(body);
      const turn = turns.shift();
      if (turn) return turn(server);
      server.state = waiting(body.max_questions);
      return sseBody([...FIRST_STAGES, stage("__interrupt__"), { type: "done", ...server.state, status: undefined }]);
    },
  });
  await page.goto(PATH);
  return server;
}

/** Makes the page's interview POST a stream that the test feeds with `push` and that never ends by itself. */
async function holdStream(page: Page) {
  await page.addInitScript((url) => {
    const real = window.fetch;
    const holder = window as unknown as { push: (events: unknown[]) => void };
    window.fetch = (input, init) => {
      if (String(input) !== url || init?.method !== "POST") return real(input, init);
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
  return (events: unknown[]) =>
    page.evaluate((list) => (window as unknown as { push: (events: unknown[]) => void }).push(list), events);
}

const main = (page: Page) => page.getByRole("main");
const alert = (page: Page) => main(page).getByRole("alert");
const text = (page: Page) => page.getByLabel("Resume text");
const count = (page: Page) => page.getByLabel("Number of questions");
const source = (page: Page) => page.getByLabel("Use the text from");
const startButton = (page: Page) => page.getByRole("button", { name: "Start interview" });
const tryAgain = (page: Page) => page.getByRole("button", { name: "Try again" });
const questionTitle = (page: Page, n: number, max: number) =>
  page.getByRole("heading", { level: 3, name: `Question ${n} of ${max}`, exact: true });

test.beforeEach(({ signedIn }) => void signedIn);

test("paste a resume, choose 1 to 20 questions (5 to start with), and get question 1", async ({ page }) => {
  const server = await open(page);
  await expect(count(page)).toHaveValue("5");
  await expect(count(page).getByRole("option")).toHaveText(Array.from({ length: 20 }, (_, i) => String(i + 1)));
  await expect(source(page)).toHaveCount(0);
  await text(page).fill(`  ${RESUME}\n`);
  await count(page).selectOption("20");
  const loads = server.sessionLoads;
  await startButton(page).click();
  await expect(questionTitle(page, 1, 20)).toBeVisible();
  await expect(page.getByText(QUESTION)).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Your question is ready." })).toHaveCount(1);
  await expect(text(page)).toHaveCount(0);
  expect(server.sent).toEqual([{ resume_text: RESUME, max_questions: 20 }]);
  await expect.poll(() => server.sessionLoads).toBeGreaterThan(loads); // the session is read again
});

test("one resume in the session: its text is filled in and can be changed", async ({ page }) => {
  const server = await open(page, NOT_STARTED, [
    doc(4, { status: "failed" }),
    doc(3, { status: "extracting" }),
    doc(2, { document_type: "job_description" }),
    doc(1),
  ]);
  await expect(text(page)).toHaveValue(textOf(1));
  await expect(source(page).getByRole("option")).toHaveText(["resume-1.pdf", "My own text"]);
  await text(page).press("End");
  await text(page).fill(`${textOf(1)} Also Redis.`);
  await startButton(page).click();
  await expect(questionTitle(page, 1, 5)).toBeVisible();
  expect(server.sent[0].resume_text).toBe(`${textOf(1)} Also Redis.`);
});

test("a resume that was read but not prepared can still be used", async ({ page }) => {
  await open(page, NOT_STARTED, [doc(1, { status: "failed", error_message: "Embedding failed: provider error" })]);
  await expect(text(page)).toHaveValue(textOf(1));
  await expect(page.getByText("Not ready yet: resume-1.pdf.")).toBeVisible();
});

test("several resumes: pick one; changes to each text are kept", async ({ page }) => {
  await open(page, NOT_STARTED, [doc(2), doc(1)]);
  await expect(text(page)).toHaveValue(textOf(2));
  await text(page).fill("My changes");
  await source(page).selectOption("resume-1.pdf");
  await expect(text(page)).toHaveValue(textOf(1));
  await source(page).selectOption("My own text");
  await expect(text(page)).toHaveValue("");
  await source(page).selectOption("resume-2.pdf");
  await expect(text(page)).toHaveValue("My changes");
});

test("a resume that loads late does not replace what was typed", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await open(page, NOT_STARTED, [doc(1)]);
  await page.route("**/api/v1/documents/?*", async (route) => (await held, route.fallback()));
  await page.reload();
  await text(page).fill("Typed first");
  release();
  await expect(source(page)).toBeVisible();
  await expect(text(page)).toHaveValue("Typed first");
  await source(page).selectOption("resume-1.pdf");
  await expect(text(page)).toHaveValue(textOf(1));
});

test("the resume text can't load: says so, pasting still works, and it can be loaded again", async ({ page }) => {
  let up = false;
  await open(page, NOT_STARTED, [doc(1)]);
  await page.route("**/api/v1/documents/d1", (route) => (up ? route.fallback() : route.abort()));
  await page.reload();
  await expect(alert(page)).toContainText("We couldn't get the text of your resume. You can paste it instead.");
  await expect(text(page)).toBeEditable();
  up = true;
  await page.getByRole("button", { name: "Load it again" }).click();
  await expect(text(page)).toHaveValue(textOf(1));
  await expect(alert(page)).toHaveCount(0);
});

for (const [name, value, message] of [
  ["empty", "", "Add at least 50 characters. This text has 0."],
  ["blank", " ".repeat(60), "Add at least 50 characters. This text has 0."],
  ["49 characters", "a".repeat(49), "Add at least 50 characters. This text has 49."],
  ["too long", "a".repeat(50_001), "Use 50,000 characters or fewer. This text has 50,001."],
] as const) {
  test(`${name}: told before anything is sent`, async ({ page }) => {
    const server = await open(page);
    await text(page).fill(value);
    await startButton(page).click();
    await expect(text(page)).toHaveAccessibleDescription(`At least 50 characters. ${message}`);
    await expect(text(page)).toBeFocused();
    expect(server.sent).toEqual([]);
    await text(page).fill(RESUME);
    await expect(page.getByText(message)).toHaveCount(0);
    await startButton(page).click();
    await expect(questionTitle(page, 1, 5)).toBeVisible();
  });
}

test("while it runs: plain words for each step, unknown stages ignored, no second start", async ({ page, shot }) => {
  const push = await holdStream(page);
  await open(page);
  await text(page).fill(RESUME);
  await startButton(page).dblclick();
  const status = page.getByRole("status");
  await expect(status.filter({ hasText: "Reading your resume…" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Interview", exact: true })).toBeFocused();
  await expect(startButton(page)).toBeHidden();
  await shot("1-reading");
  await push([...FIRST_STAGES, stage("brand_new_stage")]);
  await expect(status.filter({ hasText: "Finding your skills…" })).toBeVisible();
  await shot("2-skills");
  await push([stage("extract_skills"), stage("determine_difficulty")]);
  await expect(status.filter({ hasText: "Writing a question…" })).toBeVisible();
  await shot("3-writing");
  await push([stage("generate_question"), stage("persist_question"), stage("__interrupt__")]);
  await expect(status.filter({ hasText: "Writing a question…" })).toBeVisible();
  await expect(page.getByText(/interrupt|persist/)).toHaveCount(0);
});

test("reload or come back later: the current question again, nothing sent", async ({ page }) => {
  const server = await open(page, waiting(3));
  await expect(questionTitle(page, 1, 3)).toBeVisible();
  await page.reload();
  await expect(page.getByText(QUESTION)).toBeVisible();
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.goBack();
  await expect(page.getByText(QUESTION)).toBeVisible();
  await expect(page.getByLabel("Your answer")).toHaveValue("");
  expect(server.sent).toEqual([]);
});

for (const [name, reply, message] of [
  ["the AI fails", failed, "Something went wrong on our side."],
  ["the connection drops", dropped, "The connection was lost."],
] as const) {
  test(`${name}: clear message, and Try again continues without sending the text again`, async ({ page, shot }) => {
    const server = await open(page, NOT_STARTED, [], [
      (s) => {
        s.state = INTERRUPTED;
        return reply;
      },
    ]);
    await text(page).fill(RESUME);
    await count(page).selectOption("2");
    await startButton(page).click();
    await expect(alert(page)).toContainText("Your interview was interrupted");
    await expect(alert(page)).toContainText(message);
    await expect(alert(page)).toContainText("Everything you sent is saved");
    await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
    await shot(name.replaceAll(" ", "-"));
    await tryAgain(page).click();
    await expect(questionTitle(page, 1, 5)).toBeVisible();
    await expect(alert(page)).toHaveCount(0);
    expect(server.sent).toEqual([{ resume_text: RESUME, max_questions: 2 }, {}]);
  });
}

test("it fails before the server saved anything: the text is still there and is sent again", async ({ page, shot }) => {
  const server = await open(page, NOT_STARTED, [], [() => ({ status: 503, json: { detail: "BACKEND TEXT" } })]);
  await text(page).fill(RESUME);
  await count(page).selectOption("2");
  await startButton(page).click();
  await expect(alert(page)).toContainText("The interview did not start.");
  await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
  await expect(text(page)).toHaveValue(RESUME);
  await expect(count(page)).toHaveValue("2");
  await shot("not-started-failure");
  await tryAgain(page).click();
  await expect(questionTitle(page, 1, 2)).toBeVisible();
  expect(server.sent).toEqual([1, 2].map(() => ({ resume_text: RESUME, max_questions: 2 })));
});

test("the connection drops after the question was saved: shows it, no error", async ({ page }) => {
  const server = await open(page, NOT_STARTED, [], [
    (s) => {
      s.state = waiting();
      return dropped;
    },
  ]);
  await text(page).fill(RESUME);
  await startButton(page).click();
  await expect(questionTitle(page, 1, 5)).toBeVisible();
  await expect(alert(page)).toHaveCount(0);
  expect(server.sent).toHaveLength(1);
});

test("offline: a message right away, the text stays, and Try again works when back online", async ({ page, context }) => {
  const server = await open(page);
  await text(page).fill(RESUME);
  await page.route(`**/api/v1${ENDPOINT}`, (route) => route.abort()); // stubs answer even when offline
  await context.setOffline(true);
  await startButton(page).click();
  await expect(alert(page)).toContainText("The connection was lost.");
  await expect(text(page)).toHaveValue(RESUME);
  expect(server.sent).toEqual([]);
  await context.setOffline(false);
  await page.unroute(`**/api/v1${ENDPOINT}`);
  await tryAgain(page).click();
  await expect(questionTitle(page, 1, 5)).toBeVisible();
});

test("the connection goes silent: gives up after two minutes instead of waiting forever", async ({ page }) => {
  await holdStream(page);
  await page.clock.install();
  const server = await open(page);
  await text(page).fill(RESUME);
  await startButton(page).click();
  await expect(page.getByText("Reading your resume…")).toBeVisible();
  server.state = INTERRUPTED;
  await page.clock.runFor(121_000);
  await expect(alert(page)).toContainText("It stopped before this step was finished.");
  await expect(tryAgain(page)).toBeVisible();
});

test("reload in the middle of a turn: sends nothing by itself, shows the question when it is ready", async ({ page, shot }) => {
  const server = await open(page, INTERRUPTED);
  await expect(alert(page)).toContainText("Your interview was interrupted");
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
  await shot("reload-mid-turn");
  server.state = waiting(); // another window finished it
  await expect(questionTitle(page, 1, 5)).toBeVisible({ timeout: 10_000 });
  expect(server.sent).toEqual([]);
});

test("Continue after a reload picks the interview up", async ({ page }) => {
  const server = await open(page, INTERRUPTED);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(questionTitle(page, 1, 5)).toBeVisible();
  expect(server.sent).toEqual([{}]);
});

test("started in another window meanwhile: shows that question instead of starting again", async ({ page }) => {
  const server = await open(page);
  await text(page).fill(RESUME);
  server.state = waiting(3);
  await startButton(page).click();
  await expect(questionTitle(page, 1, 3)).toBeVisible();
  expect(server.sent).toEqual([]);
});

test("opening Documents during a turn stops it; coming back offers to continue", async ({ page }) => {
  await holdStream(page);
  const server = await open(page);
  await text(page).fill(RESUME);
  await startButton(page).click();
  await expect(page.getByText("Reading your resume…")).toBeVisible();
  server.state = INTERRUPTED;
  await page.getByRole("link", { name: "Documents", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Documents" })).toBeVisible();
  await page.getByRole("link", { name: "Interview", exact: true }).click();
  await expect(alert(page)).toContainText("Your interview was interrupted");
  await expect(page.getByText("Reading your resume…")).toHaveCount(0);
});

test("the state can't load: clear message, and Try again recovers", async ({ page, shot }) => {
  await open(page, waiting());
  await page.route(`**/api/v1${ENDPOINT}`, (route) => route.abort());
  await page.reload();
  await expect(alert(page)).toContainText("Could not load your interview.");
  await shot("load-failed");
  await page.unroute(`**/api/v1${ENDPOINT}`);
  await tryAgain(page).click();
  await expect(questionTitle(page, 1, 5)).toBeVisible();
});

test("finished: shows the report and starts a new session", async ({ page }) => {
  const server = await open(page, COMPLETED);
  await expect(page.getByRole("heading", { name: "Overall Performance" })).toBeVisible();
  await expect(page.getByText("Average score: 72 out of 100")).toBeVisible();
  await expect(main(page).getByRole("listitem").filter({ hasText: "Practise query plans" })).toBeVisible();
  await expect(page.getByText("**")).toHaveCount(0);
  await page.getByRole("button", { name: "New session" }).click();
  await expect(page.getByRole("dialog", { name: "New session" }).getByLabel("Title")).toBeFocused();
  expect(server.sent).toEqual([]);
});

test("a finished interview without report text says so", async ({ page }) => {
  await open(page, { ...COMPLETED, final_report: " " });
  await expect(page.getByText("The report has no text.")).toBeVisible();
});

test("documents still being prepared: told, and can start anyway", async ({ page, shot }) => {
  await open(page, NOT_STARTED, [
    doc(3, { status: "embedding" }),
    doc(2, { document_type: "job_description", original_filename: "job.txt", status: "processed" }),
    doc(1),
  ]);
  await expect(text(page)).toHaveValue(textOf(3));
  await expect(
    page.getByText("Not ready yet: resume-3.pdf, job.txt. The questions may not use these documents, but you can start anyway."),
  ).toBeVisible();
  await shot("documents-not-ready");
  await startButton(page).click();
  await expect(questionTitle(page, 1, 5)).toBeVisible();
});

test("every document ready: no note about it", async ({ page }) => {
  await open(page, NOT_STARTED, [doc(1)]);
  await expect(text(page)).toHaveValue(textOf(1));
  await expect(page.getByText("Not ready yet")).toHaveCount(0);
});

test("keyboard only: from the text to the first question", async ({ page }) => {
  await open(page);
  await text(page).focus();
  await page.keyboard.insertText(RESUME);
  await page.keyboard.press("Tab");
  await expect(count(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(questionTitle(page, 1, 5)).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`phone width with very long words (${colorScheme})`, async ({ page, shot }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 375, height: 700 });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const long = "W".repeat(200);
    const server = await open(page, NOT_STARTED, [doc(1, { original_filename: `${long}.pdf`, status: "processed" })]);
    await expect(text(page)).toHaveValue(textOf(1));
    expect(await overflow()).toBe(0);
    await shot(`phone-form-${colorScheme}`);
    server.state = waiting(20, `${QUESTION} ${long}`);
    await page.reload();
    await expect(questionTitle(page, 1, 20)).toBeVisible();
    expect(await overflow()).toBe(0);
    await shot(`phone-question-${colorScheme}`);
    server.state = { ...COMPLETED, final_report: `${COMPLETED.final_report}\n- ${long}` };
    await page.reload();
    await expect(page.getByText("Average score")).toBeVisible();
    expect(await overflow()).toBe(0);
    await shot(`phone-report-${colorScheme}`);
  });
}
