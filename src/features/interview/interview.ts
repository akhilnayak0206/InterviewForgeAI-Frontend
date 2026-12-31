import { ApiError } from "@/lib/api";
import type { InterviewRequest, InterviewState, InterviewStreamEvent } from "@/lib/api/types";

/** What the user wants to send. An answer always says which question it was written for. */
export type Wanted = { resume_text: string; max_questions: number } | { answer: string; question: number };

/** Query and mutation keys. */
export const interviewKeys = {
  state: (sessionId: string) => ["interview", "state", sessionId] as const,
  turn: (sessionId: string) => ["interview", "turn", sessionId] as const,
};

const MIN_RESUME = 50;
const MAX_TEXT = 50_000; // the backend saves resume and answers as messages, and those end here

/** Without the spaces around it. Counts an emoji as one character, like the backend. */
const lengthOf = (text: string) => [...text.trim()].length;

const tooLong = (length: number) =>
  length > MAX_TEXT
    ? `Use ${MAX_TEXT.toLocaleString("en")} characters or fewer. This text has ${length.toLocaleString("en")}.`
    : null;

/** Why this resume text can't be sent, or null when it can. */
export function resumeProblem(text: string): string | null {
  const length = lengthOf(text);
  if (length < MIN_RESUME) return `Add at least ${MIN_RESUME} characters. This text has ${length}.`;
  return tooLong(length);
}

/** Why this answer can't be sent, or null when it can. */
export function answerProblem(text: string): string | null {
  const length = lengthOf(text);
  return length === 0 ? "Write your answer first." : tooLong(length);
}

/** What to send, given where the interview really stands. Null when the state on the server is all there is to show. */
export function requestFor(state: InterviewState, wanted?: Wanted): InterviewRequest | null {
  if (wanted && "answer" in wanted) {
    // Any other state means that this question is already answered, for example in another window.
    const isOpen = state.status === "waiting_for_answer" && state.question_number === wanted.question;
    return isOpen ? { answer: wanted.answer } : null;
  }
  if (state.status === "interrupted") return {}; // continues with what the server saved
  return state.status === "not_started" && wanted ? wanted : null;
}

/** The server reports a stage when it is finished, so each one says what comes next. */
const NEXT_STEP = new Map([
  ["analyze_resume", "Finding your skills…"],
  ["determine_difficulty", "Writing a question…"],
  ["evaluate_answer", "Writing feedback…"],
]);

const FIRST_STEP: Partial<Record<InterviewState["status"], string>> = {
  not_started: "Reading your resume…",
  waiting_for_answer: "Grading your answer…",
};

function stepAfterFeedback({ question_number, max_questions }: InterviewState): string {
  if (!question_number || !max_questions) return "Almost done…"; // an interrupted interview doesn't say where it was
  return question_number < max_questions ? "Writing the next question…" : "Writing your report…";
}

/** What is happening now, in plain words. `state` is from before this turn. Unknown stages change nothing. */
export function currentStep(events: readonly InterviewStreamEvent[], state: InterviewState): string {
  let step = FIRST_STEP[state.status] ?? "Continuing where it stopped…";
  for (const event of events) {
    if (event.type !== "stage") continue;
    step = event.stage === "generate_feedback" ? stepAfterFeedback(state) : (NEXT_STEP.get(event.stage) ?? step);
  }
  return step;
}

/** Why a turn stopped. Never the server's own text, which is technical. */
export function failureMessage(error: Error | null): string {
  if (!(error instanceof ApiError)) return "It stopped before this step was finished.";
  if (error.status === 0) return "The connection was lost. Check your internet connection.";
  return "Something went wrong on our side. It may work in a moment.";
}
