import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import type { InterviewStatus } from "@/lib/api/types";
import { currentStep, failureMessage, requestFor, resumeProblem } from "./interview";

it("resumeProblem: 50 to 50,000 characters, without the spaces around them", () => {
  expect(resumeProblem("a".repeat(50))).toBeNull();
  expect(resumeProblem("a".repeat(50_000))).toBeNull();
  expect(resumeProblem(`  ${"a".repeat(49)}\n`)).toMatch(/at least 50 characters\. This text has 49/);
  expect(resumeProblem("😀".repeat(49))).toMatch(/has 49/);
  expect(resumeProblem("a".repeat(50_001))).toMatch(/50,000 characters or fewer\. This text has 50,001/);
});

it("requestFor: only sends what fits the state on the server", () => {
  const start = { resume_text: "text", max_questions: 5 };
  const at = (status: InterviewStatus) => ({ status, is_complete: status === "completed" });
  expect(requestFor(at("not_started"), start)).toEqual(start);
  expect(requestFor(at("not_started"))).toBeNull();
  expect(requestFor(at("interrupted"), start)).toEqual({});
  expect(requestFor(at("waiting_for_answer"), start)).toBeNull();
  expect(requestFor(at("completed"), start)).toBeNull();
});

describe("currentStep", () => {
  const stages = (...names: string[]) => names.map((stage) => ({ type: "stage" as const, stage, data: {} }));
  it("says what comes after the last finished stage", () => {
    expect(currentStep([], false)).toBe("Reading your resume…");
    expect(currentStep(stages("load_session", "retrieve_context"), false)).toBe("Reading your resume…");
    expect(currentStep(stages("analyze_resume", "extract_skills"), false)).toBe("Finding your skills…");
    expect(currentStep(stages("analyze_resume", "determine_difficulty"), false)).toBe("Writing a question…");
  });
  it("ignores __interrupt__ and unknown stages", () => {
    expect(currentStep(stages("analyze_resume", "__interrupt__", "something_new"), false)).toBe("Finding your skills…");
    expect(currentStep(stages("something_new"), true)).toBe("Continuing where it stopped…");
  });
});

it("failureMessage never shows the server's own text", () => {
  expect(failureMessage(new ApiError({ status: 200, message: "Workflow failed: secret" }))).not.toContain("Workflow");
  expect(failureMessage(new ApiError({ status: 0, message: "x" }))).toMatch(/connection was lost/);
  expect(failureMessage(null)).toMatch(/stopped/);
});
