import { createApiClient } from "../../src/lib/api/client";
import { uploadDocument } from "../../src/lib/api/documents";
import { getInterview, interviewStreamTarget } from "../../src/lib/api/interview";
import { createSession } from "../../src/lib/api/sessions";
import type { InterviewStreamEvent } from "../../src/lib/api/types";
import { createSseStream } from "../../src/lib/sseStream";
import { API_URL, expect, test } from "./fixtures";

// E4-1 (#50) against the REAL backend and AI, one screenshot per step. Two interview starts, one answer.
const RESUME = "Made-up resume: backend engineer, five years of Python, FastAPI, PostgreSQL and Redis.";

/** A tiny one-page PDF with one line of text. */
function pdf(text: string): Blob {
  const content = `BT /F1 6 Tf 10 200 Td (${text}) Tj ET`;
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 300]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  const body = objects.map((object, i) => `${i + 1} 0 obj\n${object}\nendobj\n`).join("");
  return new Blob([`%PDF-1.4\n${body}trailer\n<</Size 6/Root 1 0 R>>\n%%EOF`], { type: "application/pdf" });
}

test("start an interview, reload during and after, and read the report", async ({ page, liveUser, shot }) => {
  const client = createApiClient({ baseUrl: API_URL, getToken: () => liveUser.token });
  const text = page.getByLabel("Resume text");
  const start = page.getByRole("button", { name: "Start interview" });
  const question = (name: string) => page.getByRole("heading", { level: 3, name, exact: true });
  const slow = { timeout: 90_000 };

  const first = await createSession(client, { title: "Backend engineer at Acme" });
  await page.goto(`/sessions/${first.id}`);
  await expect(page).toHaveURL(`/sessions/${first.id}/interview`);
  await expect(text).toHaveValue("");
  await expect(page.getByLabel("Number of questions")).toHaveValue("5");
  await shot("01-empty");

  await text.fill("Too short");
  await start.click();
  await expect(page.getByText("Add at least 50 characters. This text has 9.")).toBeVisible();
  await shot("02-too-short");

  await uploadDocument(client, pdf(RESUME), "sample-resume.pdf", { document_type: "resume", session_id: first.id });
  await page.reload();
  await expect(text).toHaveValue(new RegExp("Made-up resume: backend engineer"));
  await expect(page.getByText("Not ready yet: sample-resume.pdf.")).toBeVisible();
  await page.getByLabel("Number of questions").selectOption("2");
  await shot("03-filled-from-resume");

  await start.click();
  await expect(page.getByText("Reading your resume…")).toBeVisible();
  await shot("04-reading-resume");
  await expect(page.getByText("Finding your skills…")).toBeVisible(slow);
  await shot("05-finding-skills");
  await expect(page.getByText("Writing a question…")).toBeVisible(slow);
  await shot("06-writing-question");
  await expect(question("Question 1 of 2")).toBeVisible(slow);
  await shot("07-question-1");
  const asked = (await getInterview(client, first.id)).current_question!;
  expect(asked.length).toBeGreaterThan(10);

  await page.reload();
  await expect(question("Question 1 of 2")).toBeVisible();
  await shot("08-after-reload");
  expect((await getInterview(client, first.id)).current_question).toBe(asked);

  // Second interview: reload in the middle of the turn, then continue.
  const second = await createSession(client, { title: "Data engineer at a bank" });
  await page.goto(`/sessions/${second.id}/interview`);
  await text.fill(RESUME);
  await page.getByLabel("Number of questions").selectOption("1");
  await start.click();
  await expect(page.getByText("Finding your skills…")).toBeVisible(slow);
  await page.reload();
  await expect(page.getByText("Your interview was interrupted")).toBeVisible();
  await shot("09-reloaded-during-turn");
  await page.waitForTimeout(10_000);
  expect((await getInterview(client, second.id)).status).toBe("interrupted"); // the server stopped too
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(question("Question 1 of 1")).toBeVisible(slow);
  await shot("10-continued");

  // Answering is the next ticket, so the answer goes through the API.
  const answered = await createSseStream<InterviewStreamEvent>(() => client).start(
    interviewStreamTarget(second.id, { answer: "I would check the slow query log, read the plan with EXPLAIN and add an index." }),
  );
  expect(answered.status).toBe("done");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your report" })).toBeVisible();
  await expect(page.getByText(/^Average score: \d+ out of 100$/)).toBeVisible();
  await expect(page.getByText(/^Completed · /)).toBeVisible();
  await shot("11-report");
  await page.setViewportSize({ width: 375, height: 700 });
  await shot("12-report-phone");
  await page.getByRole("button", { name: "New session" }).click();
  await expect(page.getByRole("dialog", { name: "New session" })).toBeVisible();
  await shot("13-new-session");
  await page.goto(`/sessions/${first.id}`);
  await expect(question("Question 1 of 2")).toBeVisible();
  await shot("14-question-phone");
});
