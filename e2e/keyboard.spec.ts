import { expect, mockApi, sseBody, test, USER } from "./fixtures";
import { keyboardJourney, RESUME } from "./keyboard-journey";

// E7-1 (#53): the whole journey with the keyboard only. e2e/live/keyboard.spec.ts does the same for real.
const AT = "2026-03-04T12:00:00Z";
const page1 = (items: unknown[]) => ({ json: { items, total: items.length, page: 1, page_size: 100 } });

test("sign up, add a resume, do an interview and read the report with the keyboard only", async ({ page, shot }) => {
  const session = { id: "s1", user_id: "u1", title: "Backend engineer at Acme", status: "active", summary: null, created_at: AT, updated_at: AT };
  const document = {
    id: "d1", user_id: "u1", session_id: "s1", document_type: "resume", original_filename: "sample-resume.pdf", mime_type: "application/pdf",
    file_size: 600, status: "indexed", page_count: 1, error_message: null, created_at: AT, updated_at: AT,
  };
  const sessions: object[] = [];
  const documents: object[] = [];
  const sent: object[] = [];
  let state: Record<string, unknown> = { status: "not_started", is_complete: false };
  await mockApi(page, {
    "POST /auth/signup": { status: 201, json: USER },
    "POST /auth/login": { json: { access_token: "test-token", token_type: "bearer" } },
    "GET /auth/me": { json: USER },
    "GET /sessions/": () => page1(sessions),
    "POST /sessions/": () => (sessions.push(session), { status: 201, json: session }),
    "GET /sessions/s1": { json: session },
    "GET /documents/": () => page1(documents),
    "GET /documents/d1": { json: { ...document, extracted_text: RESUME } },
    "GET /jobs/": page1([]),
    "POST /documents/upload": () => (documents.push(document), { status: 201, json: document }),
    "GET /sessions/s1/interview": () => ({ json: state }),
    "POST /sessions/s1/interview": (route) => {
      const body = route.request().postDataJSON();
      sent.push(body);
      state = body.answer
        ? { status: "completed", is_complete: true, final_report: "## Well done", average_score: 70, previous_feedback: "Good.", previous_score: 70 }
        : { status: "waiting_for_answer", is_complete: false, current_question: "How do you find a slow query?", question_number: 1, max_questions: 1 };
      return sseBody([{ type: "done", ...state }]);
    },
  });
  await keyboardJourney(page, { email: USER.email, password: "made-up-password", shot });
  expect(sent).toHaveLength(2);
});
