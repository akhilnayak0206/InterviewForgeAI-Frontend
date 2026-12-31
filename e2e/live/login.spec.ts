import { TOKEN_KEY } from "../fixtures";
import { createLiveUser, expect, test } from "./fixtures";

// Logging in through the real form against the REAL backend, one screenshot per step.
test("log in", async ({ page, shot }) => {
  const user = await createLiveUser();
  const email = page.getByLabel("Email");
  const password = page.getByLabel("Password");
  const button = page.getByRole("button", { name: "Log in" });
  const nav = page.getByRole("navigation", { name: "Main" });

  await page.goto("/login");
  await expect(button).toBeVisible();
  await shot("1-empty");

  await button.click();
  await expect(page.getByText("Enter your email.")).toBeVisible();
  await expect(page.getByText("Enter your password.")).toBeVisible();
  await shot("2-field-errors");

  await email.fill(user.email);
  await password.fill("not-the-password");
  await button.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Incorrect email or password.");
  await expect(email).toHaveValue(user.email);
  await shot("3-wrong-password");

  // The real answer, only delayed so the loading state can be photographed.
  await page.route("**/auth/login", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await password.fill(user.password);
  await button.click();
  await expect(button).toBeDisabled();
  await shot("4-submitting");
  await expect(nav).toContainText("E2E Tester");
  await expect(page).toHaveURL(/\/$/);
  await shot("5-dashboard");
  await page.unroute("**/auth/login");

  await page.goto("/login");
  await expect(page).toHaveURL(/\/$/);
  await expect(nav).toContainText("E2E Tester");
  await shot("6-signed-in-visit-to-login");

  await page.evaluate((key) => localStorage.setItem(key, "not-a-valid-token"), TOKEN_KEY);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?reason=expired$/);
  await expect(page.getByText("Your session expired")).toBeVisible();
  await expect(button).toBeVisible();
  await shot("7-expired");

  await page.setViewportSize({ width: 375, height: 700 });
  await email.pressSequentially(`  ${user.email.toUpperCase()} `);
  await password.fill(user.password);
  await shot("8-phone-capitals-and-spaces");
  await password.press("Enter");
  await expect(nav).toContainText("E2E Tester");
  await shot("9-phone-dashboard");
});
