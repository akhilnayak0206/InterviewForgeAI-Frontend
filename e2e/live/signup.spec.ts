import { expect, test } from "./fixtures";

// Signing up through the real form against the REAL backend, one screenshot per step.
const newEmail = () => `e2e+${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
const newPassword = () => `Pw-${Math.random().toString(36).slice(2)}-Aa1`;

test("sign up", async ({ page, shot }) => {
  // Next keeps the page you left in the document, hidden.
  const name = page.getByLabel("Name (optional)").filter({ visible: true });
  const email = page.getByLabel("Email").filter({ visible: true });
  const password = page.getByLabel("Password").filter({ visible: true });
  const button = page.getByRole("button", { name: "Sign up" });
  const nav = page.getByRole("navigation", { name: "Main" });
  const taken = page.getByText("This email is already registered.");
  const logOut = async () => {
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole("link", { name: "Sign up" }).click();
    await expect(button).toBeVisible();
  };

  await page.goto("/signup");
  await expect(button).toBeVisible();
  await shot("01-empty");

  await button.click();
  await expect(page.getByText("Enter your email.")).toBeVisible();
  await expect(page.getByText("Enter a password.")).toBeVisible();
  await shot("02-field-errors");

  const firstEmail = newEmail();
  await email.fill(firstEmail);
  await password.fill("short");
  await button.click();
  await expect(page.getByText("This password is too short.")).toBeVisible();
  await shot("03-short-password");

  // The browser accepts this address; the backend really answers 422.
  await email.fill("someone@site.test");
  await password.fill(newPassword());
  await button.click();
  await expect(page.getByText("Enter a valid email, like name@example.com.")).toBeVisible();
  await shot("04-email-rejected-by-backend");

  // The real answer, only delayed so the loading state can be photographed.
  await page.route("**/auth/signup", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await name.fill("Ada Lovelace");
  await email.fill(firstEmail);
  await button.click();
  await expect(button).toBeDisabled();
  await shot("05-submitting");
  await expect(nav).toContainText("Ada Lovelace");
  await expect(page).toHaveURL(/\/$/);
  await shot("06-dashboard-with-name");
  await page.unroute("**/auth/signup");

  await logOut();
  const secondEmail = newEmail();
  await email.fill(secondEmail);
  await password.fill(newPassword());
  await button.click();
  await expect(nav).toContainText(secondEmail);
  await shot("07-dashboard-without-name");

  await logOut();
  await email.fill(firstEmail);
  await password.fill(newPassword());
  await button.click();
  await expect(taken).toBeVisible();
  await shot("08-already-registered");

  await page.setViewportSize({ width: 375, height: 700 });
  await email.fill(firstEmail.toUpperCase());
  await expect(taken).toHaveCount(0);
  await button.click();
  await expect(taken).toBeVisible();
  await shot("09-phone-already-registered-in-capitals");

  // Sign-up is real; only the login after it is cut off, because a healthy backend cannot fail there.
  await page.route("**/auth/login", (route) => route.abort());
  const thirdEmail = newEmail();
  const thirdPassword = newPassword();
  await email.fill(thirdEmail);
  await password.fill(thirdPassword);
  await button.click();
  await expect(page.getByText("Your account was created")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await expect(email).toHaveValue(thirdEmail);
  await shot("10-phone-login-failed-after-sign-up");
  await page.unroute("**/auth/login");
  await password.fill(thirdPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(nav).toContainText(thirdEmail);
  await shot("11-phone-dashboard");
});
