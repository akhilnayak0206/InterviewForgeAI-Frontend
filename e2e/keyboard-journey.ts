import { expect, type Locator, type Page } from "@playwright/test";

/** One-page PDF with one line of made-up text. */
export function samplePdf(text: string): Buffer {
  const content = `BT /F1 6 Tf 10 200 Td (${text}) Tj ET`;
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 300]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  const body = objects.map((object, i) => `${i + 1} 0 obj\n${object}\nendobj\n`).join("");
  return Buffer.from(`%PDF-1.4\n${body}trailer\n<</Size 6/Root 1 0 R>>\n%%EOF`);
}

export const RESUME = "Made-up resume: backend engineer, five years of Python, FastAPI, PostgreSQL and Redis.";

/**
 * From signing up to reading the report without ever using the mouse. With `untilInterview` it stops at the filled in
 * start form, before anything is sent to the AI.
 */
export async function keyboardJourney(
  page: Page,
  { email, password, shot, untilInterview = false }: {
    email: string;
    password: string;
    shot: (step: string) => Promise<void>;
    untilInterview?: boolean;
  },
) {
  const { keyboard } = page;
  const slow = { timeout: 120_000 };
  /** Presses Tab until `target` has the focus, and checks that this can be seen. */
  async function tabTo(target: Locator) {
    await expect(target).toBeVisible();
    for (let i = 0; i < 30; i++) {
      await keyboard.press("Tab");
      if (await target.evaluate((el) => el === document.activeElement)) {
        const ring = target.and(page.locator(":focus-visible"));
        await expect(ring).toHaveCount(1);
        return;
      }
    }
    throw new Error(`Tab never reached ${target}`);
  }
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
  const heading = page.locator("h1:visible");

  await page.goto("/");
  await expect(heading).toHaveText("Log in");
  await tabTo(page.getByRole("link", { name: "Sign up" }));
  await keyboard.press("Enter");
  await expect(heading).toHaveText("Sign up");
  await expect(heading).toBeFocused();
  await tabTo(page.getByLabel("Name (optional)"));
  await keyboard.type("Keyboard Tester");
  await keyboard.press("Tab");
  await keyboard.type(email);
  await keyboard.press("Tab");
  await keyboard.type(password);
  await shot("01-sign-up");
  await keyboard.press("Enter");

  await expect(heading).toHaveText("Dashboard");
  await expect(page.getByText("No interview sessions yet")).toBeVisible();
  await tabTo(button("New session").first());
  await keyboard.press("Enter");
  await expect(page.getByLabel("Title")).toBeFocused();
  await keyboard.type("Backend engineer at Acme");
  await shot("02-new-session");
  await keyboard.press("Enter");

  await expect(heading).toHaveText("Backend engineer at Acme");
  await expect(heading).toBeFocused();
  await shot("03-session-heading-has-focus");
  await tabTo(page.getByRole("link", { name: "Documents", exact: true }));
  await keyboard.press("Enter");
  await expect(page.getByText("No documents yet")).toBeVisible();
  await tabTo(page.getByRole("radio", { name: "Resume" }));
  await keyboard.press("Space");
  await tabTo(page.getByLabel("Choose a file"));
  const chooser = page.waitForEvent("filechooser");
  await page.evaluate(() => 0); // the browser has to be listening before the key is pressed
  await keyboard.press("Enter");
  // Picking the file happens in the operating system's own window.
  await (await chooser).setFiles({ name: "sample-resume.pdf", mimeType: "application/pdf", buffer: samplePdf(RESUME) });
  await expect(page.getByText("sample-resume.pdf was added.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Documents" }).getByText("Ready", { exact: true })).toBeVisible(slow);
  await shot("04-resume-ready");

  await keyboard.press("Shift+Tab");
  for (let i = 0; i < 10 && !(await page.getByRole("link", { name: "Interview", exact: true }).evaluate((el) => el === document.activeElement)); i++) {
    await keyboard.press("Shift+Tab");
  }
  await keyboard.press("Enter");
  await expect(page.getByLabel("Resume text")).toHaveValue(/Made-up resume: backend engineer/);
  await tabTo(page.getByLabel("Number of questions"));
  await keyboard.press("Home");
  await expect(page.getByLabel("Number of questions")).toHaveValue("1");
  await tabTo(button("Start interview"));
  await shot("05-start-interview");
  if (untilInterview) return;
  await keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Question 1 of 1" })).toBeVisible(slow);
  await tabTo(page.getByLabel("Your answer"));
  await keyboard.type("I would read the plan with EXPLAIN ANALYZE and add an index on the filtered columns.");
  await shot("06-answer");
  await tabTo(button("Send answer"));
  await keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Your report" })).toBeVisible(slow);
  await expect(page.getByRole("heading", { name: "Feedback on your last answer" })).toBeFocused();
  await expect(page.getByText(/^Average score: \d+ out of 100$/)).toBeVisible();
  await shot("07-report");
}
