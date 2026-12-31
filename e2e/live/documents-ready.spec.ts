import type { Page } from "@playwright/test";
import { createApiClient } from "../../src/lib/api/client";
import { uploadDocument } from "../../src/lib/api/documents";
import { listJobs } from "../../src/lib/api/jobs";
import { createSession } from "../../src/lib/api/sessions";
import { API_URL, expect, test } from "./fixtures";

// E3-3 (#48) against the REAL backend, worker and embedding service, one screenshot per step. Made-up documents only.
// A failed preparation can't be caused from here: e2e/documents-ready.spec.ts shows it with a stubbed API.

/** Long enough to take a few seconds to prepare. */
const jobText = (company: string) =>
  Array.from({ length: 2500 }, (_, i) => `${i + 1}. ${company} (made up): build and run APIs, and explain your choices.`).join("\n");

/** Full page, without the Next.js badge that would cover a row. */
const snap = (page: Page, step: string) =>
  page.screenshot({ path: `test-results/live-documents-ready-${step}.png`, fullPage: true, style: "nextjs-portal { display: none }" });
const rows = (page: Page) => page.getByRole("list", { name: "Documents" }).getByRole("listitem");
const state = (page: Page, name: string) => rows(page).filter({ hasText: name }).getByRole("status");
const ready = { timeout: 60_000 };

test("upload, leave and refresh while preparing, ready, an older document, the Interview tab, phone", async ({
  page,
  liveUser,
}) => {
  const client = createApiClient({ baseUrl: API_URL, getToken: () => liveUser.token });
  const session = await createSession(client, { title: "Backend engineer at Acme" });
  const jobs = async () => (await listJobs(client, { page_size: 100 })).items;

  await page.goto(`/sessions/${session.id}/documents`);
  await page.getByRole("radio", { name: "Job description" }).check();
  await page
    .getByLabel("Choose a file")
    .setInputFiles({ name: "acme-job.txt", mimeType: "text/plain", buffer: Buffer.from(jobText("Acme")) });
  await expect(state(page, "acme-job.txt")).toHaveText("Preparing");
  await snap(page, "1-preparing");
  await expect.poll(async () => (await jobs()).length).toBe(1);
  await page.reload();
  await expect(state(page, "acme-job.txt")).toHaveText("Preparing");
  await snap(page, "2-preparing-after-refresh");
  await expect(state(page, "acme-job.txt")).toHaveText("Ready", ready);
  await snap(page, "3-ready");
  expect((await jobs()).map(({ status }) => status)).toEqual(["completed"]);

  // Added without the app, so nothing prepared it: like documents from before this feature.
  for (const name of ["globex-job.txt", "initech-job.txt"]) {
    await uploadDocument(client, new Blob([jobText(name)], { type: "text/plain" }), name, {
      document_type: "job_description",
      session_id: session.id,
    });
  }
  await page.reload();
  await expect(state(page, "globex-job.txt")).toHaveText("Not prepared");
  await snap(page, "4-older-documents-not-prepared");
  await page.getByRole("button", { name: "Prepare globex-job.txt" }).dblclick();
  await expect(state(page, "globex-job.txt")).toHaveText("Preparing");
  await snap(page, "5-older-document-preparing");
  await expect(state(page, "globex-job.txt")).toHaveText("Ready", ready);
  expect(await jobs()).toHaveLength(2);

  await page.getByRole("button", { name: "Prepare initech-job.txt" }).click();
  await expect(state(page, "initech-job.txt")).toHaveText("Preparing");
  await page.getByRole("link", { name: "Interview", exact: true }).click();
  await expect(page.getByText("Not ready yet: initech-job.txt.")).toBeVisible();
  await snap(page, "6-interview-tab-not-ready-yet");
  await expect(page.getByText("Not ready yet")).toHaveCount(0, ready);
  await expect(page.getByRole("button", { name: "Start interview" })).toBeVisible();
  await snap(page, "7-interview-tab-note-gone");

  await page.getByRole("link", { name: "Documents", exact: true }).click();
  await expect(rows(page).getByRole("status")).toHaveText(["Ready", "Ready", "Ready"]);
  await page.setViewportSize({ width: 375, height: 700 });
  await snap(page, "8-phone-all-ready");
  expect((await jobs()).map(({ status }) => status)).toEqual(["completed", "completed", "completed"]);
});
