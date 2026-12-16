import { describe, expect, it } from "vitest";
import { readApiUrl } from "./config";

describe("readApiUrl", () => {
  it("fails loudly when NEXT_PUBLIC_API_URL is missing or blank", () => {
    expect(() => readApiUrl(undefined)).toThrow(/NEXT_PUBLIC_API_URL is not set/);
    expect(() => readApiUrl("   ")).toThrow(/NEXT_PUBLIC_API_URL is not set/);
  });

  it("rejects values that are not absolute http(s) URLs", () => {
    expect(() => readApiUrl("127.0.0.1:8000/api/v1")).toThrow(/absolute http\(s\) URL/);
    expect(() => readApiUrl("ftp://example.com/api/v1")).toThrow(/http or https/);
  });

  it("trims whitespace and trailing slashes", () => {
    expect(readApiUrl(" http://127.0.0.1:8000/api/v1/ ")).toBe("http://127.0.0.1:8000/api/v1");
  });
});
