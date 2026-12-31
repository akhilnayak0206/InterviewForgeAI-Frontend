import type { ApiClient, StreamTarget } from "./client";
import type { InterviewRequest, InterviewState } from "./types";

/** The route has no trailing slash. */
const interviewPath = (sessionId: string) => `/sessions/${encodeURIComponent(sessionId)}/interview`;

/** GET /sessions/{id}/interview: where the interview stands, for example after a reload. */
export function getInterview(client: ApiClient, sessionId: string): Promise<InterviewState> {
  return client.request<InterviewState>({ path: interviewPath(sessionId) });
}

/**
 * Target for POST /sessions/{id}/interview (SSE, one endpoint for the whole lifecycle).
 * The first turn sends `resume_text`, later turns `answer`. After an interrupted turn the body is ignored.
 */
export function interviewStreamTarget(sessionId: string, body: InterviewRequest): StreamTarget {
  return { method: "POST", path: interviewPath(sessionId), json: body };
}
