import { expect, test } from "./fixtures";

// T5 (#16): UI kit primitives on the dev-only /kit page.
test.beforeEach(async ({ page }) => {
  await page.goto("/kit");
});

test("every component and variant renders on /kit", async ({ page, shot }) => {
  for (const name of ["Primary", "Secondary", "Danger", "Ghost", "Saving primary", "Saving secondary", "Saving danger", "Saving ghost", "Disabled primary"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  }
  for (const name of ["Button", "Input", "Card", "Spinner", "EmptyState", "Avatar"]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("status").filter({ hasText: "Loading default" })).toBeVisible();
  await expect(page.getByText("No sessions yet")).toHaveCount(2);
  await shot("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot("dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await shot("mobile");
});

test("inputs expose label and error through aria", async ({ page }) => {
  const invalid = page.getByRole("textbox", { name: "Password" }).or(page.getByLabel("Password"));
  await expect(invalid).toHaveAttribute("aria-invalid", "true");
  await expect(invalid).toHaveAccessibleDescription("At least 8 characters This password is too short.");
  const valid = page.getByRole("textbox", { name: "Email" });
  await expect(valid).not.toHaveAttribute("aria-invalid");
  await expect(valid).toHaveAccessibleDescription("");
});

test("a loading button is busy, disabled and as wide as its label", async ({ page }) => {
  const loading = page.getByRole("button", { name: "Saving primary" });
  await expect(loading).toBeDisabled();
  await expect(loading).toHaveAttribute("aria-busy", "true");
  const [box, label] = [await loading.boundingBox(), await loading.locator("span").first().boundingBox()];
  expect(Math.round(box!.width - label!.width)).toBe(34); // 2 × 16px padding + 2 × 1px border
});

test("keyboard focus is visible on buttons, links and inputs", async ({ page, shot }) => {
  const outline = () => page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  const wanted = ["Primary", "Secondary", "Danger", "Ghost", "Link"];
  for (const name of wanted) {
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveText(name);
    expect(await outline()).toBe("solid");
    if (name === "Secondary") await shot("focus-button");
  }
  await page.keyboard.press("Tab"); // loading and disabled buttons are skipped
  await expect(page.getByLabel("Full name")).toBeFocused();
  expect(await outline()).toBe("solid");
  await shot("focus-input");
});

test("/kit is not linked from the app", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('a[href="/kit"]')).toHaveCount(0);
});
