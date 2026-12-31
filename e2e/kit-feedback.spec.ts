import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// T6 (#17): toast and confirm dialog on the dev-only /_kit page.

// Viewport only: the `shot` fixture captures the full page, which moves fixed toasts and dialogs.
// The Next.js dev badge is hidden because it covers toasts at phone width.
const snap = (page: Page, step: string) =>
  page.screenshot({ path: `test-results/kit-${step}.png`, style: "nextjs-portal { display: none }" });
const toast = (page: Page, text: string) => page.getByRole("status").getByText(text);
const opener = (page: Page) => page.getByRole("button", { name: "Open confirm dialog" });
const answers = (page: Page) => page.getByText(/^Answers:/);

test.describe("toast", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install();
    await page.goto("/_kit");
  });

  test("a success toast appears, keeps focus where it was and dismisses itself", async ({ page }) => {
    const button = page.getByRole("button", { name: "Show success toast" });
    await button.click();
    await expect(toast(page, "Session saved.")).toBeVisible();
    await expect(button).toBeFocused();
    await snap(page, "toast-success");
    await page.clock.runFor(5000);
    await expect(toast(page, "Session saved.")).toHaveCount(0);
  });

  test("an error toast says it is an error and dismisses itself", async ({ page }) => {
    await page.getByRole("button", { name: "Show error toast" }).click();
    await expect(toast(page, "Could not save the session.")).toHaveText("Error: Could not save the session. Try again.");
    await snap(page, "toast-error");
    await page.clock.runFor(5000);
    await expect(toast(page, "Could not save the session.")).toHaveCount(0);
  });

  test("several toasts stack and each has its own timer", async ({ page }) => {
    await page.getByRole("button", { name: "Show success toast" }).click();
    await expect(toast(page, "Session saved.")).toBeVisible();
    await page.clock.runFor(3000);
    await page.getByRole("button", { name: "Show error toast" }).click();
    await expect(toast(page, "Could not save the session.")).toBeVisible();
    await expect(toast(page, "Session saved.")).toBeVisible();
    await page.clock.runFor(2000);
    await expect(toast(page, "Session saved.")).toHaveCount(0);
    await expect(toast(page, "Could not save the session.")).toBeVisible();
  });
});

test.describe("confirm dialog", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/_kit");
    await opener(page).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("has a name and description, and starts on Cancel", async ({ page }) => {
    const dialog = page.getByRole("dialog", { name: "Delete this session?" });
    await expect(dialog).toHaveAccessibleDescription(/This cannot be undone\.$/);
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await snap(page, "dialog-open");
  });

  test("confirm resolves true once and returns focus", async ({ page }) => {
    await page.getByRole("button", { name: "Delete session" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(answers(page)).toHaveText("Answers: true");
    await expect(opener(page)).toBeFocused();
    await snap(page, "dialog-after-confirm");
  });

  test("cancel resolves false once and returns focus", async ({ page }) => {
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(answers(page)).toHaveText("Answers: false");
    await expect(opener(page)).toBeFocused();
    await snap(page, "dialog-after-cancel");
  });

  test("Esc cancels, and the dialog can be opened again", async ({ page }) => {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(answers(page)).toHaveText("Answers: false");
    await expect(opener(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Delete session" }).click();
    await expect(answers(page)).toHaveText("Answers: false, true");
  });
});

for (const [name, setup] of [
  ["dark", (page: Page) => page.emulateMedia({ colorScheme: "dark" })],
  ["phone", (page: Page) => page.setViewportSize({ width: 375, height: 812 })],
] as const) {
  test(`toasts and dialog fit in ${name} mode`, async ({ page }) => {
    await setup(page);
    await page.goto("/_kit");
    await page.getByRole("button", { name: "Show success toast" }).click();
    await page.getByRole("button", { name: "Show error toast" }).click();
    await expect(toast(page, "Could not save the session.")).toBeInViewport({ ratio: 1 });
    await snap(page, `toast-${name}`);
    await expect(toast(page, "Could not save the session.")).toHaveCount(0, { timeout: 8000 });
    await opener(page).click();
    await expect(page.getByRole("dialog")).toBeInViewport({ ratio: 1 });
    await snap(page, `dialog-${name}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
