import type { ApiClient } from "./client";
import type { CreateSessionRequest, Page, PageParams, Session } from "./types";

/** POST /sessions/ */
export function createSession(client: ApiClient, body: CreateSessionRequest = {}): Promise<Session> {
  return client.request<Session>({ method: "POST", path: "/sessions/", json: body });
}

/** GET /sessions/ */
export function listSessions(client: ApiClient, params: PageParams = {}): Promise<Page<Session>> {
  return client.request<Page<Session>>({ path: "/sessions/", query: { ...params } });
}

/** GET /sessions/{id} */
export function getSession(client: ApiClient, sessionId: string): Promise<Session> {
  return client.request<Session>({ path: `/sessions/${encodeURIComponent(sessionId)}` });
}

/** DELETE /sessions/{id}. Soft delete; returns the session. */
export function deleteSession(client: ApiClient, sessionId: string): Promise<Session> {
  return client.request<Session>({ method: "DELETE", path: `/sessions/${encodeURIComponent(sessionId)}` });
}
