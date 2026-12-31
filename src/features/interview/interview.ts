import { ApiError } from "@/lib/api";
import type { InterviewRequest, InterviewState, InterviewStreamEvent } from "@/lib/api/types";

/** Query and mutation keys. */
export const interviewKeys = {
  state: (sessionId: string) => ["interview", "state", sessionId] as const,
  turn: (sessionId: string) => ["interview", "turn", sessionId] as const,
};

const MIN_RESUME = 50;
const MAX_RESUME = 50_000; // the backend saves the text as a message, and those end here

/** Why this resume text can't be sent, or null when it can. */
export function resumeProblem(text: string): string | null {
  const length = [...text.trim()].length; // counts an emoji as one character, like the backend
  if (length < MIN_RESUME) return `Add at least ${MIN_RESUME} characters. This text has ${length}.`;
  if (length > MAX_RESUME) {
    return `Use ${MAX_RESUME.toLocaleString("en")} characters or fewer. This text has ${length.toLocaleString("en")}.`;
  }
  return null;
}

/** What to send, given where the interview really stands. Null when the state on the server is all there is to show. */
export function requestFor(state: InterviewState, wanted?: InterviewRequest): InterviewRequest | null {
  if (state.status === "interrupted") return {}; // continues with what the server saved
  if (state.status === "not_started" && wanted?.resume_text) return wanted;
  return null;
}

/** The server reports a stage when it is finished, so each one says what comes next. */
const NEXT_STEP = new Map([
  ["analyze_resume", "Finding your skills…"],
  ["determine_difficulty", "Writing a question…"],
]);

/** What is happening now, in plain words. Stages the app does not know change nothing. */
export function currentStep(events: readonly InterviewStreamEvent[], continuing: boolean): string {
  let step = continuing ? "Continuing where it stopped…" : "Reading your resume…";
  for (const event of events) {
    if (event.type === "stage") step = NEXT_STEP.get(event.stage) ?? step;
  }
  return step;
}

/** Why a turn stopped. Never the server's own text, which is technical. */
export function failureMessage(error: Error | null): string {
  if (!(error instanceof ApiError)) return "It stopped before this step was finished.";
  if (error.status === 0) return "The connection was lost. Check your internet connection.";
  return "Something went wrong while preparing your interview. It may work in a moment.";
}
