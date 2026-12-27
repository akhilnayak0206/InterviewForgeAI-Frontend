import { chatStreamTarget } from "../../src/lib/api/chat";
import { createApiClient, type StreamTarget } from "../../src/lib/api/client";
import { interviewStreamTarget } from "../../src/lib/api/interview";
import type { ChatStreamEvent, InterviewStreamEvent } from "../../src/lib/api/types";
import { createSseStream } from "../../src/lib/sseStream";
import { API_URL, expect, test, type LiveUser } from "./fixtures";

// The stream reader against the REAL chat and interview streams (real LLM, kept short).
const clientFor = (user: LiveUser) => createApiClient({ baseUrl: API_URL, getToken: () => user.token });

async function newSession(user: LiveUser): Promise<string> {
  const session = await clientFor(user).request<{ id: string }>({
    method: "POST",
    path: "/sessions/",
    json: { title: "SSE live check" },
  });
  return session.id;
}

function run<T extends { type: string }>(user: LiveUser, target: StreamTarget) {
  return createSseStream<T>(() => clientFor(user)).start(target);
}

test("chat stream: tokens then done", async ({ liveUser }) => {
  const id = await newSession(liveUser);
  const state = await run<ChatStreamEvent>(liveUser, chatStreamTarget(id, "Reply with one short sentence."));
  expect(state.error).toBeNull();
  expect(state.status).toBe("done");
  expect(state.events.filter((e) => e.type === "token").length).toBeGreaterThan(0);
  expect(state.events.at(-1)).toMatchObject({ type: "done", message_id: expect.any(String) });
});

test("interview stream: stages then done, and a real error event", async ({ liveUser }) => {
  const id = await newSession(liveUser);
  const first = await run<InterviewStreamEvent>(
    liveUser,
    interviewStreamTarget(id, {
      resume_text: "Backend engineer, five years of Python, FastAPI, PostgreSQL and Redis in production.",
      max_questions: 1,
    }),
  );
  expect(first.error).toBeNull();
  expect(first.events[0].type).toBe("stage");
  expect(first.events.at(-1)).toMatchObject({ type: "done", is_complete: false, current_question: expect.any(String) });

  // A later turn without an answer: the backend replies HTTP 200 + an `error` event.
  const second = await run<InterviewStreamEvent>(liveUser, interviewStreamTarget(id, {}));
  expect(second.status).toBe("error");
  expect(second.error).toMatchObject({ name: "ApiError", status: 200 });
});

test("bad token becomes ApiError 401", async ({ liveUser }) => {
  const id = await newSession(liveUser);
  const state = await run<ChatStreamEvent>({ ...liveUser, token: "bad" }, chatStreamTarget(id, "hi"));
  expect(state).toMatchObject({ status: "error", error: { name: "ApiError", status: 401 } });
});
