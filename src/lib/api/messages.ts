import type { ApiClient } from "./client";
import type { CreateMessageRequest, Message, Page, PageParams } from "./types";

/** POST /sessions/{id}/messages/. The chat and interview endpoints already save their own messages. */
export function createMessage(client: ApiClient, sessionId: string, body: CreateMessageRequest): Promise<Message> {
  return client.request<Message>({
    method: "POST",
    path: `/sessions/${encodeURIComponent(sessionId)}/messages/`,
    json: body,
  });
}

/** GET /sessions/{id}/messages/ (oldest first; default page size 50). */
export function listMessages(
  client: ApiClient,
  sessionId: string,
  params: PageParams = {},
): Promise<Page<Message>> {
  return client.request<Page<Message>>({
    path: `/sessions/${encodeURIComponent(sessionId)}/messages/`,
    query: { ...params },
  });
}
