import { describe, expect, it } from "vitest";

// Proves the unit-test harness runs in CI. Real unit tests arrive with T3 (API client) and T4 (SSE reader).
describe("test harness", () => {
  it("runs", () => {
    expect(1 + 1).toBe(2);
  });
});
