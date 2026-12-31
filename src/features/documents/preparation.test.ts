import { describe, expect, it } from "vitest";
import type { Document, DocumentStatus, Job } from "@/lib/api/types";
import { pollInterval, withPreparation, type SessionDocument } from "./preparation";

const NOW = Date.parse("2026-03-04T12:00:00Z");
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();
const doc = (status: DocumentStatus, error_message: string | null = null, updated = 0) =>
  ({ status, error_message, updated_at: ago(updated) }) as Document;
const job = (status: Job["status"], created = 5, started: number | null = null) =>
  ({ status, created_at: ago(created), started_at: started === null ? null : ago(started) }) as Job;
const FAILED = "Embedding failed: technical";
const HOUR = 3600;

const cases: Array<[string, Document, Job | undefined, SessionDocument["preparation"], DocumentStatus]> = [
  ["ready", doc("indexed"), job("completed"), null, "indexed"],
  ["not read", doc("failed", "Text file is empty."), undefined, null, "failed"],
  ["not read, no reason", doc("failed"), undefined, null, "failed"],
  ["being read", doc("extracting"), undefined, null, "extracting"],
  ["read, never prepared", doc("processed", null, HOUR), undefined, "none", "processed"],
  ["waiting", doc("processed"), job("pending"), "running", "embedding"],
  ["working", doc("embedding"), job("running", 5, 2), "running", "embedding"],
  ["between two attempts", doc("failed", FAILED), job("failed", 5, 2), "running", "embedding"],
  ["tried again after it failed for good", doc("failed", FAILED), job("pending"), "running", "embedding"],
  ["waiting for 30 seconds", doc("processed"), job("pending", 30), "slow", "embedding"],
  ["third attempt, started late", doc("embedding"), job("running", HOUR, 2), "slow", "embedding"],
  ["failed for good", doc("failed", FAILED), job("dead"), "failed", "failed"],
  ["failed for good, job unknown", doc("failed", FAILED), undefined, "failed", "failed"],
  ["never picked up", doc("processed"), job("pending", HOUR), "failed", "processed"],
  ["next attempt never came", doc("failed", FAILED), job("failed", HOUR, HOUR), "failed", "failed"],
  ["worker crashed", doc("embedding"), job("running", HOUR, HOUR), "stuck", "embedding"],
  ["worker crashed, then given up", doc("embedding"), job("dead"), "stuck", "embedding"],
  ["working, job unknown", doc("embedding", null, 5), undefined, "running", "embedding"],
  ["crashed, job unknown", doc("embedding", null, HOUR), undefined, "stuck", "embedding"],
];
describe("withPreparation", () => {
  it.each(cases)("%s", (_, document, newest, preparation, status) => {
    expect(withPreparation(document, newest, NOW)).toMatchObject({ preparation, status });
  });
});

it("pollInterval: only while something is going on", () => {
  const list = (...preparations: Array<SessionDocument["preparation"]>) =>
    preparations.map((preparation) => ({ preparation }) as SessionDocument);
  expect(pollInterval()).toBe(false);
  expect(pollInterval(list(null, "none", "failed", "stuck"))).toBe(false);
  expect(pollInterval(list("slow", null))).toBe(5000);
  expect(pollInterval(list("slow", "running"))).toBe(2000);
  expect(pollInterval(list("running"), Date.now() - HOUR * 1000)).toBe(false);
});
