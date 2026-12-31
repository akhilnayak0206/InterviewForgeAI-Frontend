import { TOKEN_KEY } from "../fixtures";
import { createLiveUser, expect, test } from "./fixtures";

// The whole sign-in lifecycle against the REAL backend, one screenshot per step.
test("guard, signed in, logout, expired", async ({ page, shot }) => {
  const token = () => page.evaluate((key) => localStorage.getItem(key), TOKEN_KEY);
  const useToken = (value: string) => page.evaluate(([key, v]) => localStorage.setItem(key, v), [TOKEN_KEY, value]);

  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await shot("1-signed-out");

  const user = await createLiveUser();
  await useToken(user.token);
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toContainText("E2E Tester");
  await shot("2-signed-in");
  await page.setViewportSize({ width: 375, height: 700 });
  await shot("3-signed-in-mobile");
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await token()).toBeNull();
  await shot("4-logged-out");

  await useToken("not-a-valid-token"); // the backend really rejects this with 401
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?reason=expired$/);
  expect(await token()).toBeNull();
  await shot("5-expired");
});
