import type { Page } from "@playwright/test";
import { createApiClient } from "../../src/lib/api/client";
import { deleteDocument, getDocument, listDocuments, uploadDocument } from "../../src/lib/api/documents";
import { createSession } from "../../src/lib/api/sessions";
import { API_URL, expect, test } from "./fixtures";

// E3-2 (#47) against the REAL backend, one screenshot per step. All documents are made up here.

/** A tiny one-page PDF with these lines of text (none: a page without text, like a scan). */
function pdf(lines: string[]): string {
  const content = lines.length ? `BT /F1 12 Tf 16 TL 20 260 Td ${lines.map((line) => `(${line}) Tj T*`).join(" ")} ET` : "0 0 100 100 re f";
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 300]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return String(offset).padStart(10, "0");
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${offset} 00000 n \n`).join("")}`;
  return `${out}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
}

const RESUME = pdf(["Ada Example", "Backend engineer", "Skills: Python, Postgres, Redis", "Made-up resume for a test"]);
const LONG_JOB = [
  "Backend engineer at Acme (made up)",
  "<b>This is not bold</b> <script>alert(1)</script>",
  "",
  ...Array.from({ length: 400 }, (_, i) => `${i + 1}. Build and run APIs, and explain your choices to the team.`),
].join("\n");

const rows = (page: Page) => page.getByRole("list", { name: "Documents" }).getByRole("listitem");
const viewButton = (page: Page, name: string) => page.getByRole("button", { name: `View text of ${name}`, exact: true });
const deleteButton = (page: Page, name: string) => page.getByRole("button", { name: `Delete ${name}`, exact: true });
const confirmButton = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "Delete document" });
const textArea = (page: Page) => page.getByRole("dialog").getByRole("region", { name: "Text of the document" });
const toast = (page: Page) => page.getByRole("status").getByText("Document deleted");
/** Viewport only: the `shot` fixture takes the full page, which moves fixed toasts and dialogs. */
const shot = (page: Page, step: string) =>
  page.screenshot({ path: `test-results/live-document-detail-${step}.png`, style: "nextjs-portal { display: none }" });

test("read, close, cancel, delete, add again, deleted elsewhere, delete the session", async ({ page, liveUser }) => {
  const client = createApiClient({ baseUrl: API_URL, getToken: () => liveUser.token });
  const session = await createSession(client, { title: "Backend engineer at Acme" });
  const upload = (name: string, content: string, type: "resume" | "job_description") =>
    uploadDocument(client, new Blob([content], { type: name.endsWith(".pdf") ? "application/pdf" : "text/plain" }), name, {
      document_type: type,
      session_id: session.id,
    });
  await upload("scanned.pdf", pdf([]), "resume");
  const job = await upload("sample-job.txt", LONG_JOB, "job_description");
  const resume = await upload("sample-resume.pdf", RESUME, "resume");

  await page.goto(`/sessions/${session.id}/documents`);
  await expect(rows(page)).toHaveCount(3);
  await deleteButton(page, "scanned.pdf").scrollIntoViewIfNeeded();
  await shot(page, "01-list");

  await viewButton(page, "sample-resume.pdf").click();
  await expect(textArea(page)).toBeVisible();
  expect((await textArea(page).innerText()).trim().split(/\n+/).map((line) => line.trim())).toEqual([
    "Ada Example",
    "Backend engineer",
    "Skills: Python, Postgres, Redis",
    "Made-up resume for a test",
  ]);
  await shot(page, "02-resume-text");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(viewButton(page, "sample-resume.pdf")).toBeFocused();
  await shot(page, "03-closed");

  await viewButton(page, "sample-job.txt").click();
  await expect(textArea(page)).toContainText("<b>This is not bold</b> <script>alert(1)</script>");
  await shot(page, "04-long-text");
  await page.keyboard.press("Tab");
  await page.keyboard.press("End");
  await expect(textArea(page).getByText("400. Build")).toBeVisible();
  await expect.poll(() => textArea(page).evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(2);
  await shot(page, "05-long-text-end");
  await page.keyboard.press("Escape");

  await viewButton(page, "scanned.pdf").click();
  await expect(page.getByRole("dialog")).toContainText("Please upload a PDF with selectable text.");
  await shot(page, "06-failed-document-reason");
  await page.keyboard.press("Escape");

  await deleteButton(page, "sample-resume.pdf").click();
  await expect(page.getByRole("dialog", { name: "Delete “sample-resume.pdf”?" })).toBeVisible();
  await shot(page, "07-confirm");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(rows(page)).toHaveCount(3);
  await shot(page, "08-cancelled");

  await deleteButton(page, "sample-resume.pdf").click();
  await confirmButton(page).click();
  await expect(toast(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await shot(page, "09-deleted");
  await expect(getDocument(client, resume.id)).rejects.toMatchObject({ status: 404 }); // really gone
  await expect(toast(page)).toHaveCount(0, { timeout: 8000 });

  await page.getByRole("radio", { name: "Resume" }).check();
  await page
    .getByLabel("Choose a file")
    .setInputFiles({ name: "sample-resume.pdf", mimeType: "application/pdf", buffer: Buffer.from(RESUME) });
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByText("sample-resume.pdf was added.")).toBeVisible();
  await shot(page, "10-same-file-added-again");

  await deleteDocument(client, job.id); // "another tab"
  await deleteButton(page, "sample-job.txt").click();
  await confirmButton(page).click();
  await expect(toast(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByText(/could not/i)).toHaveCount(0);
  await shot(page, "11-already-deleted-elsewhere");

  await page.setViewportSize({ width: 375, height: 700 });
  const long = `${"very-long-file-name-".repeat(10)}.txt`;
  await upload(long, LONG_JOB, "job_description");
  await page.reload();
  await viewButton(page, long).click();
  await expect(textArea(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toBeInViewport({ ratio: 1 });
  await shot(page, "12-phone-long-text");
  await page.keyboard.press("Escape");
  await deleteButton(page, long).click();
  await expect(confirmButton(page)).toBeInViewport({ ratio: 1 });
  await shot(page, "13-phone-confirm");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.keyboard.press("Escape");
  await viewButton(page, long).click();
  await shot(page, "14-phone-dark");
  await page.keyboard.press("Escape");
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1280, height: 720 });

  // Deleting a session deletes its documents too, as its dialog now says.
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await page.getByRole("button", { name: "Delete Backend engineer at Acme" }).click();
  await expect(page.getByRole("dialog")).toContainText("Its messages and documents are deleted too. This cannot be undone.");
  await shot(page, "15-delete-session-dialog");
  await page.getByRole("dialog").getByRole("button", { name: "Delete session" }).click();
  await expect(page.getByText("Session deleted")).toBeVisible();
  expect((await listDocuments(client)).total).toBe(0);
});
