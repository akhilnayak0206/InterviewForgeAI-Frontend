import { expect, test } from "./fixtures";

// E2-3 (#42) against the REAL backend, one screenshot per step.

test("create the first session, then a second one, then on a phone", async ({ page, liveUser, shot }) => {
  void liveUser;
  const openers = page.getByRole("button", { name: "New session" });
  const dialog = page.getByRole("dialog", { name: "New session" });
  const title = dialog.getByLabel("Title");
  const submit = dialog.getByRole("button", { name: "Create session" });
  const rows = page.getByRole("list", { name: "Sessions" }).getByRole("listitem");
  const heading = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });
  const back = page.getByRole("link", { name: "Back to dashboard" });

  await page.goto("/");
  await expect(page.getByText("No interview sessions yet")).toBeVisible();
  await expect(openers).toHaveCount(2);
  await shot("1-empty-dashboard");

  await openers.last().click();
  await expect(title).toBeFocused();
  await shot("2-dialog-open");

  await submit.click();
  await expect(dialog.getByText("Enter a title.")).toBeVisible();
  await shot("3-empty-title");

  await title.fill("  Backend engineer at a startup  ");
  await shot("4-filled-in");

  await submit.click();
  await expect(page).toHaveURL(/\/sessions\/[0-9a-f-]{36}(\/documents)?$/);
  await expect(heading("Backend engineer at a startup")).toBeVisible();
  await shot("5-session-page");

  await back.click();
  await expect(rows).toHaveText([/^Backend engineer at a startup/]);
  await expect(dialog).toHaveCount(0);
  await shot("6-back-on-dashboard");

  await openers.click();
  await title.fill("Data analyst at a bank");
  await page.keyboard.press("Enter");
  await expect(heading("Data analyst at a bank")).toBeVisible();
  await back.click();
  await expect(rows).toHaveText([/^Data analyst at a bank/, /^Backend engineer at a startup/]);
  await shot("7-second-session-on-top");

  await page.setViewportSize({ width: 375, height: 700 });
  await shot("8-phone-dashboard");
  await openers.click();
  await title.fill("Frontend developer at an agency");
  await shot("9-phone-dialog");
  await submit.click();
  await expect(heading("Frontend developer at an agency")).toBeVisible();
  await page.reload(); // from the backend this time, not from the create response
  await expect(heading("Frontend developer at an agency")).toBeVisible();
  await shot("10-phone-session-page");
});
