import { devices, type Page } from "@playwright/test";
import { samplePdf } from "../keyboard-journey";
import { expect, test } from "./fixtures";

// Takes the pictures of the README (docs/screenshots) from the REAL app, backend and AI, on a computer and a phone.
// Run it after a change to the UI: npm run test:live -- readme. It needs about 20 requests to the AI provider.
// Short, because the sample PDF has one line and the backend reads only what fits on the page.
const RESUME = "Sam Sample, backend engineer: 5 years of Python, FastAPI, PostgreSQL and Redis. Built an order service.";
const JOB = "Acme is looking for a backend engineer who builds reliable APIs with Python, PostgreSQL and Redis.";
const ANSWER = `First I would measure: find the slow requests in the logs and read the query plan with EXPLAIN ANALYZE.

Then I would add an index that matches the filter and the sort order, and check that the plan uses it. For data that is read far more often than it changes, I would use cache-aside with Redis: read from the cache, load from PostgreSQL on a miss, delete the key in the same code path that writes, and set a short expiry as a safety net.

I would keep each write in one transaction, make retries safe with an idempotency key, and prove the result with a load test before and after.`;
const slow = { timeout: 90_000 };

async function journey(page: Page, folder: string, questions: string) {
  const id = `${Date.now()}`;
  let step = 0;
  const shot = async (name: string, top?: string) => {
    if (top) await heading(top).evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - 32));
    else await page.evaluate(() => scrollTo(0, 0));
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `docs/screenshots/${folder}/${String(++step).padStart(2, "0")}-${name}.png` });
  };
  const button = (name: string) => page.getByRole("button", { name, exact: true }).filter({ visible: true });
  const tab = (name: string) => page.getByRole("navigation", { name: "Session" }).getByRole("link", { name });
  const field = (label: string) => page.getByLabel(label, { exact: true }).filter({ visible: true });
  const heading = (name: string) => page.getByRole("heading", { name, exact: true }).filter({ visible: true });

  await page.goto("/signup");
  await field("Name (optional)").fill("Sam Sample");
  await field("Email").fill(`e2e+${id}@example.com`);
  await field("Password").fill(`Pw-${id}-Aa1`);
  await button("Sign up").click();
  await expect(heading("Dashboard")).toBeVisible();
  for (const title of ["Data engineer at Globex", "Backend engineer at Acme"]) {
    await button("New session").first().click();
    await field("Title").fill(title);
    await button("Create session").click();
    await expect(field("Resume text")).toBeVisible();
    if (title.startsWith("Data")) await page.getByRole("link", { name: "Back to dashboard" }).click();
  }

  await tab("Documents").click();
  const rows = page.getByRole("list", { name: "Documents" }).getByRole("listitem");
  const files = [
    { kind: "Resume", name: "sam-sample-resume.pdf", mimeType: "application/pdf", buffer: samplePdf(RESUME) },
    { kind: "Job description", name: "acme-backend-engineer.txt", mimeType: "text/plain", buffer: Buffer.from(JOB) },
  ];
  for (const [index, { kind, ...file }] of files.entries()) {
    await page.getByRole("radio", { name: kind }).check();
    await page.getByLabel("Choose a file").setInputFiles(file);
    await expect(rows).toHaveCount(index + 1);
  }
  await expect(rows.getByText("Ready", { exact: true })).toHaveCount(2, { timeout: 60_000 });
  await shot("documents");

  await tab("Interview").click();
  await expect(field("Resume text")).toHaveValue(/Sam Sample/);
  await field("Number of questions").selectOption(questions);
  await shot("start-interview");
  await button("Start interview").click();
  await expect(heading(`Question 1 of ${questions}`)).toBeVisible(slow);
  await shot("question");
  for (let n = 1; n <= Number(questions); n++) {
    await field("Your answer").fill(ANSWER);
    await button("Send answer").click();
    await expect(heading(n < Number(questions) ? `Question ${n + 1} of ${questions}` : "Your report")).toBeVisible(slow);
    if (n === 1 && n < Number(questions)) await shot("feedback");
  }
  await shot("report", "Your report");

  await tab("Chat").click();
  await field("Your message").fill("Give me two short tips for my next interview.");
  await button("Send").click();
  await expect(button("Stop")).toBeVisible();
  await expect(button("Stop")).toHaveCount(0, slow);
  await expect(button("Send again")).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `docs/screenshots/${folder}/${String(++step).padStart(2, "0")}-chat.png` });
  await tab("History").click();
  await expect(heading("History")).toBeVisible();
  await shot("history", "History");
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page.getByRole("main").getByText(/^Completed · /)).toBeVisible();
  await shot("dashboard");
}

test("AI: README pictures on a computer", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await journey(page, "desktop", "2");
});

test.describe("phone", () => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
  test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });
  test("AI: README pictures on a phone", async ({ page }) => {
    test.setTimeout(240_000);
    await journey(page, "phone", "1");
  });
});
