import { createApiClient } from "../../src/lib/api/client";
import { getInterview } from "../../src/lib/api/interview";
import { createSession } from "../../src/lib/api/sessions";
import { API_URL, expect, test } from "./fixtures";

// E4-2 (#51) against the REAL backend and AI, one screenshot per step. One interview of two questions.
const RESUME = "Made-up resume: backend engineer, five years of Python, FastAPI, PostgreSQL and Redis.";
const FIRST = "I would check the slow query log, read the plan with EXPLAIN ANALYZE and add an index on the filtered columns.";
const SECOND = "I would cache the result in Redis with a short expiry, and clear it when the data changes.";

test("answer two questions, continue after an interruption, and read the report", async ({ page, liveUser, shot }) => {
  test.setTimeout(400_000);
  const client = createApiClient({ baseUrl: API_URL, getToken: () => liveUser.token });
  const session = await createSession(client, { title: "Backend engineer at Acme" });
  const main = page.getByRole("main");
  const answer = page.getByLabel("Your answer", { exact: true });
  const send = page.getByRole("button", { name: "Send answer" });
  const heading = (name: string) => page.getByRole("heading", { level: 3, name, exact: true });
  const slow = { timeout: 120_000 };

  await page.goto(`/sessions/${session.id}/interview`);
  await page.getByLabel("Resume text").fill(RESUME);
  await page.getByLabel("Number of questions").selectOption("2");
  await page.getByRole("button", { name: "Start interview" }).click();
  await expect(heading("Question 1 of 2")).toBeVisible(slow);
  await shot("01-question-1");

  await send.click();
  await expect(page.getByText("Write your answer first.")).toBeVisible();
  await shot("02-empty-answer");

  await answer.fill(FIRST);
  await shot("03-typed-answer");
  await send.click();
  await expect(page.getByText("Grading your answer…")).toBeVisible();
  await shot("04-grading");
  await expect(page.getByText("Writing feedback…")).toBeVisible(slow);
  await shot("05-writing-feedback");
  await expect(heading("Question 2 of 2")).toBeVisible(slow);
  await expect(heading("Feedback on your last answer")).toBeFocused();
  await expect(page.getByText(/^Score: \d+ out of 100$/)).toBeVisible();
  await expect(answer).toHaveValue("");
  await shot("06-feedback-and-question-2");

  const saved = await getInterview(client, session.id);
  await page.reload();
  await expect(heading("Question 2 of 2")).toBeVisible();
  await expect(page.getByText(`Score: ${saved.previous_score} out of 100`)).toBeVisible();
  await shot("07-after-reload");

  await answer.fill(SECOND);
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(main.getByText(/^In progress · /)).toBeVisible();
  await page.getByRole("link", { name: "Backend engineer at Acme" }).click();
  await expect(answer).toBeVisible(); // the hidden copy of the page also has the text
  await expect(answer).toHaveValue(SECOND);
  await shot("08-text-kept-after-leaving");

  // Leaving during grading closes the connection, and the server stops: a real interruption.
  // Clicked from inside the page, because a fast model is done with a step before Playwright sees it.
  await page.evaluate(() => {
    const timer = setInterval(() => {
      if (!document.querySelector("main")!.innerText.includes("Writing feedback…")) return;
      clearInterval(timer);
      document.querySelector<HTMLElement>("nav a[href$='/documents']")!.click();
    }, 10);
  });
  await send.click();
  await expect(page.getByRole("heading", { level: 2, name: "Documents" })).toBeVisible(slow);
  await page.getByRole("link", { name: "Interview", exact: true }).click();
  await expect(page.getByText("Your interview was interrupted")).toBeVisible();
  await expect(main.getByText(SECOND)).toBeVisible();
  await shot("09-interrupted");
  await page.getByRole("button", { name: /^(Try again|Continue)$/ }).click();
  await expect(heading("Your report")).toBeVisible(slow);
  await expect(heading("Feedback on your last answer")).toBeVisible();
  await expect(page.getByText(/^Average score: \d+ out of 100$/)).toBeVisible();
  await expect(main.getByText(/^Completed · /)).toBeVisible();
  await shot("10-report");
  await page.setViewportSize({ width: 375, height: 700 });
  await shot("11-report-phone");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot("12-report-phone-dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1280, height: 720 });

  // Graded and saved once, also after the interruption.
  await page.getByRole("link", { name: "History", exact: true }).click();
  await expect(main.getByText(SECOND)).toHaveCount(1);
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  // Next.js keeps the session page in the document, hidden, and it has the same text.
  await expect(main.getByText(/^Completed · /).filter({ visible: true })).toBeVisible();
  await page.waitForTimeout(300); // the browser still has the height of the page before
  await shot("13-dashboard-completed");
});
