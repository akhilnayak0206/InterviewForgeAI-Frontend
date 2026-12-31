import { devices, type Page } from "@playwright/test";
import { createApiClient } from "../../src/lib/api/client";
import { createMessage } from "../../src/lib/api/messages";
import { TOKEN_KEY } from "../fixtures";
import { samplePdf } from "../keyboard-journey";
import { API_URL, expect, test } from "./fixtures";

// Every basic flow that needs no AI, against the REAL backend, on every kind of screen.
test.describe.configure({ mode: "parallel" });

const screens = {
  desktop: { viewport: { width: 1280, height: 720 } },
  "desktop-large": { viewport: { width: 1920, height: 1080 } },
  "laptop-small": { viewport: { width: 1024, height: 640 } },
  tablet: devices["iPad Mini"],
  "phone-pixel": devices["Pixel 7"],
  "phone-iphone": devices["iPhone 15"],
  "phone-smallest": devices["iPhone SE"],
  "phone-sideways": devices["iPhone 15 landscape"],
};

/** What is wrong with the layout: outside the window, covered, or too small to touch. */
const layoutProblems = (page: Page) =>
  page.evaluate(() => {
    const problems: string[] = [];
    const name = (el: Element) => `${el.tagName} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}"`;
    const scrolls = (el: Element | null): boolean =>
      !!el && el !== document.body && (/auto|scroll/.test(getComputedStyle(el).overflowX) || scrolls(el.parentElement));
    if (document.documentElement.scrollWidth > innerWidth) problems.push(`page is ${document.documentElement.scrollWidth} wide`);
    for (const el of document.body.querySelectorAll("*")) {
      const { left, right, width } = el.getBoundingClientRect();
      if (width > 1 && el.checkVisibility() && (right > innerWidth + 0.5 || left < -0.5) && !scrolls(el.parentElement)) {
        problems.push(`outside the window: ${name(el)}`);
      }
    }
    const inText = (el: Element) => getComputedStyle(el).display === "inline";
    for (const el of document.querySelectorAll("button, a, select, textarea, input:not([type=file], [type=radio])")) {
      const { width, height } = el.getBoundingClientRect();
      if (el.checkVisibility() && !inText(el) && (width < 24 || height < 24)) {
        problems.push(`hard to touch (${Math.round(width)}x${Math.round(height)}): ${name(el)}`);
      }
    }
    return problems;
  });

for (const [name, device] of Object.entries(screens)) {
  // The browser stays Chromium. A device adds its screen, touch and user agent.
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = {
    userAgent: undefined,
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
    ...device,
  };

  test.describe(name, () => {
    test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });

    test(`every basic flow on ${name}`, async ({ page, context }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        // The browser itself logs every refused request; those are expected below.
        if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) errors.push(message.text());
      });
      let step = 0;
      const check = async (what: string) => {
        await page.screenshot({ path: `test-results/flows-${name}-${String(++step).padStart(2, "0")}-${what}.png` });
        expect.soft(await layoutProblems(page), what).toEqual([]);
      };
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const email = `e2e+${id}@example.com`;
      const password = `Pw-${id}-Aa1`;
      // Next.js keeps the page before in the document, hidden.
      const field = (label: string) => page.getByLabel(label, { exact: true }).filter({ visible: true });
      const visibleText = (text: string) => page.getByText(text).filter({ visible: true });
      const button = (label: string | RegExp) => page.getByRole("button", { name: label, exact: true }).filter({ visible: true });
      const tab = (label: string) => page.getByRole("navigation", { name: "Session" }).getByRole("link", { name: label });
      const heading = page.locator("h1:visible");
      const dialog = page.getByRole("dialog");
      const press = (target: ReturnType<typeof button>) => (hasTouch ? target.tap() : target.click());

      // Sign up, including every mistake
      await page.goto("/");
      await expect(heading).toHaveText("Log in");
      await check("log-in");
      await press(page.getByRole("link", { name: "Sign up" }));
      await expect(heading).toHaveText("Sign up");
      await press(button("Sign up"));
      await expect(visibleText("Enter your email.")).toBeVisible();
      await check("sign-up-mistakes");
      await field("Name (optional)").fill("Sam Sample");
      await field("Email").fill(email);
      await field("Password").fill(password);
      await press(button("Sign up"));
      await expect(heading).toHaveText("Dashboard");
      await expect(visibleText("No interview sessions yet")).toBeVisible();
      await check("dashboard-empty");

      // Log out, wrong password, log in
      await press(button("Log out"));
      await expect(heading).toHaveText("Log in");
      await field("Email").fill(email.toUpperCase());
      await field("Password").fill("wrong-password");
      await press(button("Log in"));
      await expect(page.getByRole("main").getByRole("alert")).toHaveText("Incorrect email or password.");
      await check("wrong-password");
      await field("Password").fill(password);
      await press(button("Log in"));
      await expect(heading).toHaveText("Dashboard");
      await page.reload();
      await expect(heading).toHaveText("Dashboard"); // still logged in

      // Create a session
      await press(button("New session").first());
      await press(button("Create session"));
      await expect(visibleText("Enter a title.")).toBeVisible();
      await field("Title").fill("Backend engineer at Acme");
      await check("new-session");
      await press(button("Create session"));
      await expect(heading).toHaveText("Backend engineer at Acme");
      await expect(field("Resume text")).toBeVisible();
      const sessionId = page.url().split("/")[4];

      // Documents: add both kinds, follow until ready, read, delete
      await press(tab("Documents"));
      await expect(visibleText("No documents yet")).toBeVisible();
      await page.getByRole("radio", { name: "Resume" }).check();
      await page.getByLabel("Choose a file").setInputFiles({
        name: "sam-sample-resume.pdf",
        mimeType: "application/pdf",
        buffer: samplePdf("Made-up resume: backend engineer, five years of Python, FastAPI, PostgreSQL and Redis."),
      });
      const rows = page.getByRole("list", { name: "Documents" }).getByRole("listitem");
      await expect(rows).toHaveCount(1);
      await page.getByRole("radio", { name: "Job description" }).check();
      await page.getByLabel("Choose a file").setInputFiles({
        name: "acme-job.txt",
        mimeType: "text/plain",
        buffer: Buffer.from(`Made-up job ${id}: build APIs in Python.`),
      });
      await expect(rows).toHaveCount(2);
      await expect(rows.getByText("Ready", { exact: true })).toHaveCount(2, { timeout: 60_000 });
      await check("documents-ready");
      await press(button("View text of acme-job.txt"));
      await expect(dialog.getByText("build APIs in Python")).toBeVisible();
      await check("document-text");
      await press(dialog.getByRole("button", { name: "Close" }));
      await expect(dialog).toHaveCount(0);
      await press(button("Delete acme-job.txt"));
      await check("delete-document");
      await press(dialog.getByRole("button", { name: "Delete document" }));
      await expect(rows).toHaveCount(1);

      // Interview form, filled in from the resume
      await press(tab("Interview"));
      await expect(field("Resume text")).toHaveValue(/Made-up resume: backend engineer/);
      await field("Number of questions").selectOption("2");
      await check("interview-form");
      await field("Resume text").fill("Too short");
      await press(button("Start interview"));
      await expect(visibleText("Add at least 50 characters.")).toBeVisible();

      // Chat and History, with messages stored without the AI
      await press(tab("Chat"));
      await expect(visibleText("Talk to the interviewer")).toBeVisible();
      const notice = await visibleText("Document deleted").boundingBox();
      const send = await button("Send").boundingBox();
      expect(notice!.y + notice!.height, "the notice does not cover Send").toBeLessThanOrEqual(send!.y);
      await check("chat-empty");
      await context.setOffline(true);
      await field("Your message").fill("Hello");
      await press(button("Send"));
      await expect(button("Send again")).toBeVisible();
      await check("chat-offline");
      await context.setOffline(false);
      const token = await page.evaluate((key) => localStorage.getItem(key), TOKEN_KEY);
      const client = createApiClient({ baseUrl: API_URL, getToken: () => token });
      for (let n = 1; n <= 26; n++) {
        await createMessage(client, sessionId, { role: "assistant", content: `**Question ${n}:** what does \`EXPLAIN\` show?` });
        await createMessage(client, sessionId, { role: "user", content: `Made-up answer ${n}: the plan of a query, with its cost.` });
      }
      await page.reload();
      await expect(visibleText("Made-up answer 26")).toBeInViewport();
      await expect(field("Your message")).toBeInViewport();
      await check("chat-long");
      await press(tab("History"));
      await expect(page.getByRole("heading", { level: 2, name: "History" })).toBeVisible();
      await expect(visibleText("Made-up answer 26")).toBeVisible();
      await press(button("Load earlier"));
      await expect(visibleText("Made-up answer 1:")).toBeVisible();
      await check("history");

      // Back and forward in the browser, a wrong link, and deleting the session
      await press(page.getByRole("link", { name: "Back to dashboard" }));
      await expect(heading).toHaveText("Dashboard");
      await page.goBack();
      await expect(heading).toHaveText("Backend engineer at Acme");
      await page.goForward();
      await expect(heading).toHaveText("Dashboard");
      await check("dashboard");
      await press(button("Delete Backend engineer at Acme"));
      await press(dialog.getByRole("button", { name: "Cancel" }));
      await press(button("Delete Backend engineer at Acme"));
      await check("delete-session");
      await press(dialog.getByRole("button", { name: "Delete session" }));
      await expect(visibleText("No interview sessions yet")).toBeVisible();
      await page.goto(`/sessions/${sessionId}`);
      await expect(heading).toHaveText("Session not found");
      await check("session-not-found");
      await page.goto("/nothing-here");
      await expect(heading).toHaveText("Page not found");
      await check("page-not-found");
      expect(errors).toEqual([]);
    });
  });
}
