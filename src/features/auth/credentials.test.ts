import { expect, it } from "vitest";
import { normalizeEmail } from "./credentials";

it("trims and lowercases an email", () => {
  expect(normalizeEmail("  Ada.Lovelace@Example.COM \n")).toBe("ada.lovelace@example.com");
  expect(normalizeEmail("   ")).toBe("");
});
