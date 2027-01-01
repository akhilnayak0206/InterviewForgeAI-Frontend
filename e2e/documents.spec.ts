import type { Page, Route } from "@playwright/test";
import type { Document } from "../src/lib/api/types";
import { ME, USER, expect, mockApi, test, type MockResponse } from "./fixtures";

// E3-1 (#46): add a resume or job description to a session.
const ID = "11111111-1111-4111-8111-111111111111";
const PATH = `/sessions/${ID}/documents`;
const SESSION = {
  id: ID,
  user_id: USER.id,
  title: "Backend engineer at Acme",
  status: "active",
  summary: null,
  created_at: "2026-03-04T12:00:00Z",
  updated_at: "2026-03-04T12:00:00Z",
};
const SCANNED =
  "No text could be extracted from this PDF. It may be a scanned document (image-only). Please upload a PDF with selectable text.";
const MB = 1024 * 1024;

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

type Sent = { type: string | null; session: string | null; body: string };
const down: MockResponse = { status: 503, json: { detail: "BACKEND TEXT" } };

/**
 * Opens the page over `documents` (newest first). Without `upload`, an upload is stored and answered like the
 * backend does; with it, the test decides. Preparing a document finishes at once (see documents-ready.spec.ts).
 */
async function open(
  page: Page,
  documents: Document[] = [],
  upload?: (route: Route) => MockResponse | Promise<MockResponse>,
) {
  const sent: Sent[] = [];
  const listed: URLSearchParams[] = [];
  await mockApi(page, {
    ...ME,
    [`GET /sessions/${ID}`]: { json: SESSION },
    "GET /documents/": (route) => {
      const params = new URL(route.request().url()).searchParams;
      listed.push(params);
      const number = Number(params.get("page"));
      const size = Number(params.get("page_size"));
      const items = documents.slice((number - 1) * size, number * size);
      return { json: { items, total: documents.length, page: number, page_size: size } };
    },
    "GET /jobs/": { json: { items: [], total: 0, page: 1, page_size: 100 } },
    "POST /documents/d1/embed": () => {
      const index = documents.findIndex(({ id }) => id === "d1");
      documents[index] = { ...documents[index], status: "indexed" };
      return { status: 202, json: { status: "pending", created_at: new Date().toISOString(), started_at: null } };
    },
    "POST /documents/upload": (route) => {
      const params = new URL(route.request().url()).searchParams;
      const body = route.request().postDataBuffer()?.toString("latin1") ?? "";
      sent.push({ type: params.get("document_type"), session: params.get("session_id"), body });
      if (upload) return upload(route);
      const added = doc(documents.length + 1, {
        document_type: params.get("document_type") as Document["document_type"],
        original_filename: /filename="([^"]*)"/.exec(body)![1],
      });
      documents.unshift(added);
      return { status: 201, json: added };
    },
  });
  await page.goto(PATH);
  await expect(page.getByRole("heading", { level: 2, name: "Documents" })).toBeVisible();
  return { sent, listed };
}

/** The buttons at the end of every row. */
const BUTTONS = "View textDelete";
const PREPARING = "Getting this document ready for the interview.";
const NOT_PREPARED = "Prepare this document so that the interview can use it.";
const rows = (page: Page) => page.getByRole("list", { name: "Documents" }).getByRole("listitem");
const input = (page: Page) => page.getByLabel("Choose a file");
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const choose = (page: Page, type: "Resume" | "Job description") => page.getByRole("radio", { name: type }).check();
const file = (name: string, content: string | Buffer = "%PDF-1.4 made up", mimeType = "application/pdf") => ({
  name,
  mimeType,
  buffer: Buffer.from(content),
});

/** Fires a real drag event with files on `target`. */
const drag = (page: Page, event: "dragover" | "drop", target: string, names: string[]) =>
  page.evaluate(
    ([event, target, names]) => {
      const dataTransfer = new DataTransfer();
      for (const name of names) dataTransfer.items.add(new File(["made up"], name));
      const dragEvent = new DragEvent(event, { dataTransfer, bubbles: true, cancelable: true });
      document.querySelector(target)!.dispatchEvent(dragEvent);
      return dragEvent.defaultPrevented; // otherwise the browser opens the file
    },
    [event, target, names] as const,
  );

test.beforeEach(({ signedIn }) => void signedIn);

test("no documents: says what to add and why; types and limit are visible first", async ({ page }) => {
  const { listed } = await open(page);
  await expect(page.getByText("No documents yet")).toBeVisible();
  await expect(page.getByText(/Add your resume and the job description, so the interview can be about/)).toBeVisible();
  await expect(page.getByText("Resume: PDF. Job description: PDF or .txt. Up to 10 MB.")).toBeVisible();
  expect(listed[0].get("session_id")).toBe(ID);
});

test("lists name, type, size and status", async ({ page }) => {
  await open(page, [
    doc(6, { status: "extracting" }),
    doc(5, { status: "embedding", file_size: 10 * MB, updated_at: new Date().toISOString() }),
    doc(4, { status: "indexed", file_size: 900 }),
    doc(3, { status: "failed", error_message: SCANNED }),
    doc(2, { document_type: "job_description", original_filename: "job.txt" }),
    doc(1, { original_filename: "  " }),
  ]);
  await expect(rows(page)).toHaveText([
    /^file-6.pdfReadingResume · 2 KBIf this doesn't change, the file may be password-protected/,
    `file-5.pdfPreparingResume · 10.0 MB${PREPARING}${BUTTONS}`,
    `file-4.pdfReadyResume · 900 B${BUTTONS}`,
    `file-3.pdfCouldn't readResume · 2 KB${SCANNED}${BUTTONS}`,
    `job.txtNot preparedJob description · 2 KB${NOT_PREPARED}${BUTTONS}Prepare`,
    `Unnamed fileNot preparedResume · 2 KB${NOT_PREPARED}${BUTTONS}Prepare`,
  ]);
});

test("more than one page of documents: all are listed", async ({ page }) => {
  const { listed } = await open(page, Array.from({ length: 103 }, (_, i) => doc(103 - i)));
  await expect(rows(page)).toHaveCount(103);
  await expect(rows(page).last()).toContainText("file-1.pdf");
  expect(listed.map((params) => params.get("page"))).toEqual(["1", "2"]);
});

test("the list can't load: message and Try again; adding still works", async ({ page }) => {
  let up = false;
  await open(page);
  await page.route("**/documents/?*", (route) => (up ? route.fallback() : route.abort()));
  await page.reload();
  await expect(alert(page)).toContainText("Could not load your documents.");
  up = true;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("No documents yet")).toBeVisible();
});

test("pick a resume: shows it is uploading, then lists it; it can't be sent twice", async ({ page, shot }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const documents: Document[] = [];
  const { sent } = await open(page, documents, async () => {
    await held;
    const added = doc(1, { original_filename: "resume.pdf" });
    documents.push(added);
    return { status: 201, json: added };
  });
  await choose(page, "Resume");
  await input(page).setInputFiles(file("resume.pdf"));
  await expect(page.getByRole("status").filter({ hasText: "Adding resume.pdf (resume)…" })).toBeVisible();
  await expect(input(page)).toHaveAttribute("aria-disabled", "true");
  await shot("uploading");
  await input(page).setInputFiles(file("resume.pdf"));
  await drag(page, "drop", "main", ["resume.pdf"]);

  // Leaving and coming back doesn't make a second upload possible either.
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.goBack();
  await expect(page.getByText("Adding resume.pdf (resume)…")).toBeVisible();
  await choose(page, "Resume");
  await input(page).setInputFiles(file("resume.pdf"));

  release();
  await expect(rows(page)).toHaveText([`resume.pdfReadyResume · 2 KB${BUTTONS}`]);
  await expect(page.getByText("Adding resume.pdf")).toHaveCount(0);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ type: "resume", session: ID });
  expect(sent[0].body).toContain('name="file"; filename="resume.pdf"\r\nContent-Type: application/pdf\r\n');
});

test("after adding a file, the type has to be chosen again", async ({ page }) => {
  await open(page);
  await choose(page, "Resume");
  await input(page).setInputFiles(file("resume.pdf"));
  await expect(page.getByText("resume.pdf was added.")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Resume" })).not.toBeChecked();
});

for (const mimeType of ["text/plain;charset=utf-8", "application/octet-stream"]) {
  test(`a .txt job description is sent as exactly text/plain (browser says "${mimeType}")`, async ({ page }) => {
    const { sent } = await open(page);
    await choose(page, "Job description");
    await input(page).setInputFiles(file("JOB.TXT", "Made-up job", mimeType));
    await expect(rows(page)).toHaveText([`JOB.TXTReadyJob description · 2 KB${BUTTONS}`]);
    expect(sent[0].type).toBe("job_description");
    expect(sent[0].body).toContain("Content-Type: text/plain\r\n\r\nMade-up job");
  });
}

test("drop a file anywhere on the page", async ({ page, shot }) => {
  const { sent } = await open(page);
  await choose(page, "Job description");
  expect(await drag(page, "dragover", "h1", ["job.txt"])).toBe(true);
  await shot("dragging");
  expect(await drag(page, "drop", "h1", ["job.txt"])).toBe(true);
  await expect(rows(page)).toHaveText([`job.txtReadyJob description · 2 KB${BUTTONS}`]);
  // A dropped File here has an empty type.
  expect(sent[0].body).toContain("Content-Type: text/plain\r\n");
});

test("dropping several files, or before choosing a type, sends nothing", async ({ page }) => {
  const { sent } = await open(page);
  await drag(page, "drop", "main", ["resume.pdf"]);
  await expect(alert(page)).toHaveText("First choose if this is your resume or a job description.");
  await choose(page, "Resume");
  await expect(alert(page)).toHaveCount(0);
  await drag(page, "drop", "main", ["a.pdf", "b.pdf"]);
  await expect(alert(page)).toHaveText("Add one file at a time.");
  expect(sent).toHaveLength(0);
});

test("keyboard only: choose a type, open the file picker, keep focus", async ({ page }) => {
  await open(page);
  await input(page).focus();
  await page.keyboard.press("Enter");
  await expect(alert(page)).toHaveText("First choose if this is your resume or a job description.");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Space");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(1);
  await choose(page, "Resume");
  await page.keyboard.press("Tab");
  await expect(input(page)).toBeFocused();
  const picker = page.waitForEvent("filechooser");
  await page.evaluate(() => 0); // the browser has to be listening before the key is pressed
  await page.keyboard.press("Enter");
  await (await picker).setFiles(file("resume.pdf"));
  await expect(rows(page)).toHaveCount(1);
  await expect(input(page)).toBeFocused();
});

const refused: Array<[string, "Resume" | "Job description", ReturnType<typeof file>, string]> = [
  ["a .txt resume", "Resume", file("resume.txt", "x", "text/plain"), "A resume must be a PDF file."],
  ["a Word file", "Job description", file("job.docx", "x"), "A job description must be a PDF or .txt file."],
  ["an empty file", "Resume", file("resume.pdf", ""), "This file is empty. Choose another one."],
  [
    "a file over 10 MB",
    "Resume",
    file("resume.pdf", Buffer.alloc(10 * MB + 1)),
    "This file is over 10 MB. Choose a smaller one.",
  ],
];
for (const [name, type, bad, message] of refused) {
  test(`${name} is refused and not sent; a good file works next`, async ({ page }) => {
    const { sent } = await open(page);
    await choose(page, type);
    await input(page).setInputFiles(bad);
    await expect(alert(page)).toHaveText(message);
    expect(sent).toHaveLength(0);
    await input(page).setInputFiles(file("good.pdf"));
    await expect(rows(page)).toHaveCount(1);
    await expect(alert(page)).toHaveCount(0);
  });
}

const duplicates: Array<[string, Document[], string]> = [
  ["same type", [doc(1, { file_size: 16 })], "You already added this file to this session."],
  [
    "other type",
    [doc(1, { file_size: 16, document_type: "job_description" })],
    "You already added this file to this session as a job description.",
  ],
  [
    "earlier attempt failed",
    [doc(1, { file_size: 16, status: "failed", error_message: SCANNED })],
    "You already added this file, but it couldn't be read. Add a different copy of it.",
  ],
];
for (const [name, documents, message] of duplicates) {
  test(`already in this session (${name})`, async ({ page }) => {
    await open(page, documents, () => ({ status: 409, json: { detail: "BACKEND TEXT" } }));
    await choose(page, "Resume");
    await input(page).setInputFiles(file("resume.pdf")); // 16 bytes
    await expect(alert(page)).toHaveText(`resume.pdf${message}`);
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
    await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
    await expect(rows(page)).toHaveCount(1);
  });
}

const failures: Array<[string, string, RegExp]> = [
  ["scanned", SCANNED, /Please upload a PDF with selectable text\.View textDelete$/],
  ["password", "PDF is password-protected. Please upload an unprotected PDF.", /Please upload an unprotected PDF\.View textDelete$/],
  ["blank text", "Text file is empty.", /Text file is empty\. Add one with the job description in it\.View textDelete$/],
  [
    "damaged",
    "Failed to open PDF: Failed to open file '/app/uploads/u1/x.pdf' as type pdf.",
    /The file may be damaged\. Check that it opens on your computer, save a new copy and add that\.View textDelete$/,
  ],
];
for (const [name, error_message, reason] of failures) {
  test(`unreadable file (${name}): listed as failed with a plain reason`, async ({ page }) => {
    const documents: Document[] = [];
    await open(page, documents, () => {
      documents.push(doc(1, { status: "failed", error_message }));
      return { status: 201, json: documents[0] };
    });
    await choose(page, "Resume");
    await input(page).setInputFiles(file("file-1.pdf"));
    await expect(rows(page)).toHaveText([reason]);
    await expect(rows(page)).toContainText("Couldn't read");
    await expect(page.getByText("file-1.pdf was added, but we couldn't read it.")).toBeVisible();
    await expect(page.getByText("/app/")).toHaveCount(0);
  });
}

for (const [name, fails, message] of [
  ["server error", (): MockResponse => down, "Something went wrong on the server"],
  ["no connection", null, "We couldn't reach the server"],
] as const) {
  test(`${name}: clear message, and Try again sends the same file`, async ({ page, shot }) => {
    let up = false;
    const documents: Document[] = [];
    const { sent } = await open(page, documents, () => {
      if (!up) return fails!();
      documents.push(doc(1, { original_filename: "resume.pdf" }));
      return { status: 201, json: documents[0] };
    });
    if (!fails) await page.route("**/documents/upload?*", (route) => (up ? route.fallback() : route.abort()));
    await choose(page, "Resume");
    await input(page).setInputFiles(file("resume.pdf"));
    await expect(alert(page)).toContainText(message);
    await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
    await shot(name.replace(" ", "-"));
    up = true;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(alert(page)).toHaveCount(0);
    await expect(input(page)).toBeFocused();
    expect(sent.at(-1)!.body).toContain('filename="resume.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4 made up');
  });
}

test("offline: fails right away instead of waiting", async ({ page, context }) => {
  await open(page);
  await page.route("**/documents/upload?*", (route) => route.abort()); // stubs answer even when offline
  await choose(page, "Resume");
  await context.setOffline(true);
  await input(page).setInputFiles(file("resume.pdf"));
  await expect(alert(page)).toContainText("We couldn't reach the server");
  await context.setOffline(false);
});

test("a file the backend refuses (400): plain message, no retry", async ({ page }) => {
  await open(page, [], () => ({ status: 400, json: { detail: "BACKEND TEXT" } }));
  await choose(page, "Resume");
  await input(page).setInputFiles(file("resume.pdf"));
  await expect(alert(page)).toHaveText("resume.pdfThis doesn't look like a valid file. Check that it opens on your computer.");
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`phone width with a very long file name (${colorScheme})`, async ({ page, shot }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 375, height: 700 });
    const long = `${"W".repeat(200)}.pdf`;
    await open(page, [doc(2, { original_filename: long, status: "failed", error_message: SCANNED }), doc(1)], () => down);
    await choose(page, "Resume");
    await input(page).setInputFiles(file(long));
    await expect(alert(page)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
    await shot(`phone-${colorScheme}`);
  });
}
