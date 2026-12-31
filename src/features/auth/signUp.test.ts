import { expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { EMAIL_INVALID, EMAIL_TAKEN, PASSWORD_SHORT, rejectedFields } from "./signUp";

const technical = ["value is not a valid email address: The part after the @-sign is a special-use name"];

it("puts our own words on the fields the backend rejected", () => {
  const invalid = new ApiError({ status: 422, message: "x", fieldErrors: { email: technical, password: ["x"] } });
  expect(rejectedFields(invalid)).toEqual({ email: EMAIL_INVALID, password: PASSWORD_SHORT });
  const taken = new ApiError({ status: 409, message: "User with this email already exists" });
  expect(rejectedFields(taken)).toEqual({ email: EMAIL_TAKEN });
});

it("is null when the failure is not about a field", () => {
  expect(rejectedFields(null)).toBeNull();
  expect(rejectedFields(new Error("boom"))).toBeNull();
  expect(rejectedFields(new ApiError({ status: 500, message: "Internal server error" }))).toBeNull();
});
