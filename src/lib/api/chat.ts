import type { ApiClient, StreamTarget } from "./client";
import type { ChatRequest, ChatResponse } from "./types";

/** POST /sessions/{id}/chat/ (non-streaming). */
export function sendChat(client: ApiClient, sessionId: string, content: string): Promise<ChatResponse> {
  const body: ChatRequest = { content };
  return client.request<ChatResponse>({
    method: "POST",
    path: `/sessions/${encodeURIComponent(sessionId)}/chat/`,
    json: body,
  });
}

/**
 * Target for POST /sessions/{id}/chat/stream (SSE). Consumed by the stream reader (T4), which must use
 * fetch, not EventSource: the request is a POST with an Authorization header.
 */
export function chatStreamTarget(sessionId: string, content: string): StreamTarget {
  const body: ChatRequest = { content };
  return { method: "POST", path: `/sessions/${encodeURIComponent(sessionId)}/chat/stream`, json: body };
}
