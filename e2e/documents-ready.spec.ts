import type { Page } from "@playwright/test";
import type { Document, Job } from "../src/lib/api/types";
import { ME, USER, expect, mockApi, test, type MockResponse } from "./fixtures";

// E3-3 (#48): get documents ready for the interview.
const ID = "11111111-1111-4111-8111-111111111111";
const TECHNICAL = "Embedding failed: Error code: 401 - BACKEND TEXT";
const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
const SESSION = {
  id: ID,
  user_id: USER.id,
  title: "Backend engineer at Acme",
  status: "active",
  summary: null,
  created_at: "2026-03-04T12:00:00Z",
  updated_at: "2026-03-04T12:00:00Z",
};

const doc = (n: number, overrides: Partial<Document> = {}): Document => ({
  id: `d${n}`,
  user_id: USER.id,
  session_id: ID,
  document_type: "resume",
  original_filename: `file-${n}.pdf`,
  mime_type: "application/pdf",
  file_size: 2048,
  status: "processed",
  page_count: 1,
  error_message: null,
  created_at: "2026-03-04T12:00:00Z",
  updated_at: "2026-03-04T12:00:00Z",
  ...overrides,
});

const job = (documentId: string, overrides: Partial<Job> = {}): Job => ({
  id: `job-${documentId}`,
  user_id: USER.id,
  job_type: "embed_document",
  status: "pending",
  payload: { document_id: documentId },
  result: null,
  error: null,
  progress: 0,
  progress_message: null,
  attempts: 0,
  max_attempts: 3,
  created_at: ago(1),
  started_at: null,
  completed_at: null,
  ...overrides,
});

type Backend = {
  documents: Document[];
  jobs: Job[];
  /** Ids sent to POST /documents/{id}/embed. */
  started: string[];
  /** How often the list was asked for. */
  polls: number;
  /** Runs before a start is stored; may delay it, or refuse it. */
  onStart?: () => MockResponse | void | Promise<MockResponse | void>;
  /** The worker: changes document `id` and its newest job. */
  work: (id: string, document: Partial<Document>, job: Partial<Job>) => void;
};

/** Opens a tab of the session over a small backend. Nothing is prepared until the test calls `work`. */
async function open(page: Page, documents: Document[], jobs: Job[] = [], tab = "documents"): Promise<Backend> {
  const backend: Backend = {
    documents,
    jobs,
    started: [],
    polls: 0,
    work: (id, document, change) => {
      Object.assign(backend.documents.find((item) => item.id === id)!, document);
      Object.assign(backend.jobs.find(({ payload }) => payload.document_id === id)!, change);
    },
  };
  await mockApi(page, {
    ...ME,
    [`GET /sessions/${ID}`]: { json: SESSION },
    [`GET /sessions/${ID}/interview`]: { json: { status: "not_started", is_complete: false } },
    "GET /sessions/": { json: { items: [SESSION], total: 1, page: 1, page_size: 20 } },
    "GET /jobs/": () => ({ json: { items: backend.jobs, total: backend.jobs.length, page: 1, page_size: 100 } }),
    "GET /documents/": () => {
      backend.polls++;
      return { json: { items: backend.documents, total: backend.documents.length, page: 1, page_size: 100 } };
    },
    "POST /documents/upload": () => {
      const added = doc(9, { updated_at: ago(0) });
      backend.documents.unshift(added);
      return { status: 201, json: added };
    },
    ...Object.fromEntries(
      [1, 2, 9].flatMap((n) => [
        [`GET /documents/d${n}`, { json: { ...doc(n), extracted_text: "Ada Example, backend engineer. Made-up resume text." } }],
        [
          `POST /documents/d${n}/embed`,
          async () => {
            backend.started.push(`d${n}`);
            const refused = await backend.onStart?.();
            if (refused) return refused;
            backend.jobs.unshift(job(`d${n}`));
            return { status: 202, json: backend.jobs[0] };
          },
        ],
      ]),
    ),
  });
  await page.goto(`/sessions/${ID}/${tab}`);
  return backend;
}

/** Full page, without the Next.js badge that would cover a row. */
const snap = (page: Page, step: string) =>
  page.screenshot({ path: `test-results/documents-ready-${step}.png`, fullPage: true, style: "nextjs-portal { display: none }" });
const rows = (page: Page) => page.getByRole("list", { name: "Documents" }).getByRole("listitem");
const state = (page: Page) => rows(page).first().getByRole("status");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function upload(page: Page) {
  await page.getByRole("radio", { name: "Resume" }).check();
  await page
    .getByLabel("Choose a file")
    .setInputFiles({ name: "file-9.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 made up") });
}
/** Waits longer than one poll and expects none. */
async function expectNoPolling(page: Page, backend: Backend) {
  await page.waitForTimeout(500); // whatever was on its way
  const before = backend.polls;
  await page.waitForTimeout(6000);
  expect(backend.polls).toBe(before);
}

test.beforeEach(({ signedIn }) => void signedIn);

test("preparing starts by itself after an upload: Preparing, then Ready, then no more requests", async ({ page }) => {
  const backend = await open(page, []);
  await upload(page);
  await expect(state(page)).toHaveText("Preparing");
  await expect(rows(page)).toContainText("Getting this document ready for the interview.");
  await expect(rows(page).getByRole("button")).toHaveText(["View text", "Delete"]);
  await snap(page, "preparing");
  backend.work("d9", { status: "embedding" }, { status: "running", started_at: ago(0), progress: 25 });
  const before = backend.polls;
  await expect.poll(() => backend.polls).toBeGreaterThan(before);
  await expect(state(page)).toHaveText("Preparing");
  backend.work("d9", { status: "indexed" }, { status: "completed", progress: 100 });
  await expect(state(page)).toHaveText("Ready");
  await expect(rows(page)).toHaveText(["file-9.pdfReadyResume · 2 KBView textDelete"]);
  expect(backend.started).toEqual(["d9"]);
  await expectNoPolling(page, backend);
});

test("a file that couldn't be read is not prepared, and doesn't offer it", async ({ page }) => {
  const backend = await open(page, [doc(1, { status: "failed", error_message: "Text file is empty." })]);
  await expect(state(page)).toHaveText("Couldn't read");
  await expect(rows(page).getByRole("button")).toHaveText(["View text", "Delete"]);
  await expectNoPolling(page, backend);
  expect(backend.started).toEqual([]);
});

test("refreshing and leaving while it is preparing: the current state is there on return", async ({ page }) => {
  // Waiting: the document itself still says "processed".
  const backend = await open(page, [doc(1)], [job("d1")]);
  await expect(state(page)).toHaveText("Preparing");
  await page.reload();
  await expect(state(page)).toHaveText("Preparing");
  await expect(button(page, "Prepare file-1.pdf")).toHaveCount(0);

  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expectNoPolling(page, backend);
  backend.work("d1", { status: "indexed" }, { status: "completed" });
  await page.goBack();
  await expect(state(page)).toHaveText("Ready");
  expect(backend.started).toEqual([]);
});

test("in a hidden tab it stops asking, and catches up on return", async ({ page }) => {
  const backend = await open(page, [doc(1)], [job("d1")]);
  await expect(state(page)).toHaveText("Preparing");
  const show = (visibility: "hidden" | "visible") =>
    page.evaluate((value) => {
      Object.defineProperty(document, "visibilityState", { value, configurable: true });
      window.dispatchEvent(new Event("visibilitychange"));
    }, visibility);
  await show("hidden");
  await expectNoPolling(page, backend);
  backend.work("d1", { status: "indexed" }, { status: "completed" });
  await show("visible");
  await expect(state(page)).toHaveText("Ready");
});

test("after 30 seconds it says it takes longer, and keeps checking", async ({ page }) => {
  const backend = await open(page, [doc(1)], [job("d1", { created_at: ago(27) })]);
  await expect(rows(page)).toContainText("Getting this document ready for the interview.");
  await expect(rows(page)).toContainText("This is taking longer than expected.");
  await expect(state(page)).toHaveText("Preparing");
  await snap(page, "slow");
  const before = backend.polls;
  await expect.poll(() => backend.polls, { timeout: 8000 }).toBeGreaterThan(before);
  backend.work("d1", { status: "indexed" }, { status: "completed" });
  await expect(state(page)).toHaveText("Ready", { timeout: 8000 });
});

test("a failed attempt that is tried again by itself is still Preparing; the last one says so and offers Try again", async ({
  page,
}) => {
  const failed = { status: "failed", error_message: TECHNICAL } as const;
  const backend = await open(page, [doc(1, failed)], [job("d1", { status: "failed", attempts: 1, started_at: ago(1), error: TECHNICAL })]);
  await expect(state(page)).toHaveText("Preparing");
  await expect(rows(page).getByRole("button")).toHaveText(["View text", "Delete"]);
  backend.work("d1", {}, { status: "dead", attempts: 3 });
  await expect(state(page)).toHaveText("Couldn't prepare");
  await expect(rows(page)).toContainText("We read this document, but couldn't get it ready for the interview. Try again.");
  await expect(rows(page)).toContainText("You can still practise: start the interview and paste your resume text there.");
  await expect(page.getByText(/BACKEND TEXT|Embedding|Couldn't read/)).toHaveCount(0);
  await snap(page, "failed");
  await expectNoPolling(page, backend);

  await button(page, "Try again to prepare file-1.pdf").focus();
  await page.keyboard.press("Enter");
  await expect(state(page)).toHaveText("Preparing");
  await expect(button(page, "View text of file-1.pdf")).toBeFocused();
  backend.work("d1", { status: "indexed", error_message: null }, { status: "completed" });
  await expect(state(page)).toHaveText("Ready");
  expect(backend.started).toEqual(["d1"]);
});

test("an older document that was never prepared can be prepared, once", async ({ page }) => {
  const backend = await open(page, [doc(2), doc(1)]);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  backend.onStart = () => held;
  await expect(state(page)).toHaveText("Not prepared");
  await snap(page, "not-prepared");
  await button(page, "Prepare file-2.pdf").evaluate((element: HTMLButtonElement) => {
    element.click();
    element.click();
  });
  await expect(state(page)).toHaveText("Preparing");
  await expect(button(page, "Prepare file-2.pdf")).toHaveCount(0);
  await expect(button(page, "Prepare file-1.pdf")).toBeVisible();
  release();
  await expect.poll(() => backend.jobs.length).toBe(1);
  backend.work("d2", { status: "indexed" }, { status: "completed" });
  await expect(state(page)).toHaveText("Ready");
  expect(backend.started).toEqual(["d2"]);
});

test("already started in another tab: not started again", async ({ page }) => {
  const backend = await open(page, [doc(1)]);
  await expect(state(page)).toHaveText("Not prepared");
  backend.jobs.unshift(job("d1"));
  await button(page, "Prepare file-1.pdf").click();
  await expect(state(page)).toHaveText("Preparing");
  await expect(button(page, "Prepare file-1.pdf")).toHaveCount(0);
  expect(backend.started).toEqual([]);
});

for (const [name, refusal] of [
  ["server error", { status: 503, json: { detail: "BACKEND TEXT" } }],
  ["no connection", null],
] as const) {
  test(`starting fails (${name}): the document is listed, and Try again works`, async ({ page }) => {
    const backend = await open(page, []);
    if (refusal) backend.onStart = () => refusal;
    else await page.route("**/api/v1/documents/d9/embed", (route) => route.abort());
    await upload(page);
    await expect(page.getByText("file-9.pdf was added.")).toBeVisible();
    await expect(state(page)).toHaveText("Couldn't prepare");
    await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
    backend.onStart = undefined;
    await page.unroute("**/api/v1/documents/d9/embed");
    await button(page, "Try again to prepare file-9.pdf").click();
    await expect(state(page)).toHaveText("Preparing");
    backend.work("d9", { status: "indexed" }, { status: "completed" });
    await expect(state(page)).toHaveText("Ready");
  });
}

test("nothing happened for a long time: stops asking, and offers what can be done", async ({ page }) => {
  const hour = ago(3600);
  const backend = await open(
    page,
    [doc(2), doc(1, { status: "embedding" })],
    [job("d2", { created_at: hour }), job("d1", { status: "running", created_at: hour, started_at: hour })],
  );
  // Never picked up: can be started again. Stopped halfway: the backend refuses that.
  await expect(rows(page).first()).toContainText("couldn't get it ready for the interview. Try again.");
  await expect(button(page, "Try again to prepare file-2.pdf")).toBeVisible();
  await expect(rows(page).last()).toContainText("Getting this document ready stopped halfway. Delete it and add the file again.");
  await expect(button(page, "Try again to prepare file-1.pdf")).toHaveCount(0);
  await snap(page, "gave-up");
  await expectNoPolling(page, backend);
});

test("a check that fails keeps the last state and goes on", async ({ page }) => {
  const backend = await open(page, [doc(1)], [job("d1")]);
  await expect(state(page)).toHaveText("Preparing");
  let refused = 0;
  await page.route("**/api/v1/jobs/?*", (route) => (refused++, route.abort()));
  await expect.poll(() => refused, { timeout: 8000 }).toBeGreaterThan(1);
  await expect(state(page)).toHaveText("Preparing");
  await page.unroute("**/api/v1/jobs/?*");
  backend.work("d1", { status: "indexed" }, { status: "completed" });
  await expect(state(page)).toHaveText("Ready", { timeout: 8000 });
});

test("the Interview tab's note about unready documents goes away by itself", async ({ page }) => {
  const failed = { status: "failed", error_message: TECHNICAL } as const;
  // Between two attempts, when the document itself says "failed".
  const backend = await open(page, [doc(1, failed)], [job("d1", { status: "failed", started_at: ago(1) })], "interview");
  await expect(page.getByText("Not ready yet: file-1.pdf.")).toBeVisible();
  await expect(page.getByLabel("Resume text")).toHaveValue(/Ada Example/);
  await snap(page, "interview-not-ready");
  backend.work("d1", { status: "indexed", error_message: null }, { status: "completed" });
  await expect(page.getByText("Not ready yet")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start interview" })).toBeVisible();
  await expectNoPolling(page, backend);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`phone width with a very long file name, every state (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 375, height: 700 });
    const long = `${"W".repeat(200)}.pdf`;
    await open(
      page,
      [
        doc(4, { original_filename: long }),
        doc(3, { original_filename: long, status: "failed", error_message: TECHNICAL }),
        doc(2, { original_filename: "  " }),
        doc(1, { status: "indexed" }),
      ],
      [job("d4"), job("d3", { status: "dead" })],
    );
    await expect(rows(page).getByRole("status")).toHaveText(["Preparing", "Couldn't prepare", "Not prepared", "Ready"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    expect((await button(page, "Prepare Unnamed file").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await snap(page, `phone-${colorScheme}`);
  });
}
