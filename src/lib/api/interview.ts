import type { StreamTarget } from "./client";
import type { InterviewRequest } from "./types";

/**
 * Target for POST /sessions/{id}/interview (SSE, one endpoint for the whole lifecycle).
 * Turn 1 sends `resume_text`; later turns send `answer`. The route has no trailing slash.
 * Consumed by the stream reader (T4).
 */
export function interviewStreamTarget(sessionId: string, body: InterviewRequest): StreamTarget {
  return { method: "POST", path: `/sessions/${encodeURIComponent(sessionId)}/interview`, json: body };
}
