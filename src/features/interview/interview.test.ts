import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import type { InterviewState, InterviewStatus } from "@/lib/api/types";
import { answerProblem, currentStep, failureMessage, requestFor, resumeProblem } from "./interview";

it("resumeProblem: 50 to 50,000 characters, without the spaces around them", () => {
  expect(resumeProblem("a".repeat(50))).toBeNull();
  expect(resumeProblem("a".repeat(50_000))).toBeNull();
  expect(resumeProblem(`  ${"a".repeat(49)}\n`)).toMatch(/at least 50 characters\. This text has 49/);
  expect(resumeProblem("😀".repeat(49))).toMatch(/has 49/);
  expect(resumeProblem("a".repeat(50_001))).toMatch(/50,000 characters or fewer\. This text has 50,001/);
});

it("answerProblem: something, and at most 50,000 characters", () => {
  expect(answerProblem("a")).toBeNull();
  expect(answerProblem(" \n ")).toBe("Write your answer first.");
  expect(answerProblem(` ${"😀".repeat(50_000)} `)).toBeNull();
  expect(answerProblem("a".repeat(50_001))).toMatch(/50,000 characters or fewer\. This text has 50,001/);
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

it("requestFor: an answer only goes to the question it was written for", () => {
  const answer = { answer: "text", question: 2 };
  const waiting = (question_number: number): InterviewState => ({
    status: "waiting_for_answer",
    is_complete: false,
    question_number,
  });
  expect(requestFor(waiting(2), answer)).toEqual({ answer: "text" });
  expect(requestFor(waiting(3), answer)).toBeNull();
  expect(requestFor({ status: "interrupted", is_complete: false }, answer)).toBeNull();
  expect(requestFor({ status: "completed", is_complete: true }, answer)).toBeNull();
});

describe("currentStep", () => {
  const stages = (...names: string[]) => names.map((stage) => ({ type: "stage" as const, stage, data: {} }));
  const start: InterviewState = { status: "not_started", is_complete: false };
  const interrupted: InterviewState = { status: "interrupted", is_complete: false };
  const at = (question_number: number): InterviewState => ({
    status: "waiting_for_answer",
    is_complete: false,
    question_number,
    max_questions: 2,
  });
  it("says what comes after the last finished stage", () => {
    expect(currentStep([], start)).toBe("Reading your resume…");
    expect(currentStep(stages("load_session", "retrieve_context"), start)).toBe("Reading your resume…");
    expect(currentStep(stages("analyze_resume", "extract_skills"), start)).toBe("Finding your skills…");
    expect(currentStep(stages("analyze_resume", "determine_difficulty"), start)).toBe("Writing a question…");
  });
  it("grading: feedback, then the next question or the report", () => {
    expect(currentStep(stages("load_session"), at(1))).toBe("Grading your answer…");
    expect(currentStep(stages("evaluate_answer"), at(1))).toBe("Writing feedback…");
    expect(currentStep(stages("evaluate_answer", "generate_feedback"), at(1))).toBe("Writing the next question…");
    expect(currentStep(stages("evaluate_answer", "generate_feedback"), at(2))).toBe("Writing your report…");
    expect(currentStep(stages("generate_feedback"), interrupted)).toBe("Almost done…");
  });
  it("ignores __interrupt__ and unknown stages", () => {
    expect(currentStep(stages("analyze_resume", "__interrupt__", "something_new"), start)).toBe("Finding your skills…");
    expect(currentStep(stages("something_new"), interrupted)).toBe("Continuing where it stopped…");
  });
});

it("failureMessage never shows the server's own text", () => {
  expect(failureMessage(new ApiError({ status: 200, message: "Workflow failed: secret" }))).not.toContain("Workflow");
  expect(failureMessage(new ApiError({ status: 0, message: "x" }))).toMatch(/connection was lost/);
  expect(failureMessage(null)).toMatch(/stopped/);
});
