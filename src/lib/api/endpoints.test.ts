import { describe, expect, it } from "vitest";
import { createApiClient } from "./client";
import { getUser, me, signup } from "./auth";
import { deleteSession, getSession, listSessions } from "./sessions";
import { createMessage, listMessages } from "./messages";
import { chatStreamTarget } from "./chat";
import { getInterview, interviewStreamTarget } from "./interview";
import { deleteDocument, embedDocument, getDocument, listDocuments, uploadDocument } from "./documents";
import { getJob, listJobs } from "./jobs";
import { getHealth, getRoot } from "./health";
import { API_BASE, fakeFetch, jsonResponse } from "./testing";

const SID = "11111111-1111-1111-1111-111111111111";
const DID = "22222222-2222-2222-2222-222222222222";
const JID = "33333333-3333-3333-3333-333333333333";

function setup(body: unknown = {}, status = 200) {
  const fake = fakeFetch(() => jsonResponse(body, status));
  const client = createApiClient({ baseUrl: API_BASE, fetch: fake.fetch, getToken: () => "tok" });
  return { client, calls: fake.calls };
}

describe("endpoint paths match docs/API.md", () => {
  it("auth and users", async () => {
    const { client, calls } = setup({});
    await me(client);
    await getUser(client, "u-1");
    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual([
      `GET ${API_BASE}/auth/me`,
      `GET ${API_BASE}/users/u-1`,
    ]);
  });

  it("sessions: create, list, get, delete", async () => {
    const { client, calls } = setup({});
    await listSessions(client);
    await getSession(client, SID);
    await deleteSession(client, SID);
    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual([
      `GET ${API_BASE}/sessions/`,
      `GET ${API_BASE}/sessions/${SID}`,
      `DELETE ${API_BASE}/sessions/${SID}`,
    ]);
  });

  it("messages: create and list keep the trailing slash", async () => {
    const { client, calls } = setup({});
    await createMessage(client, SID, { role: "user", content: "hi" });
    await listMessages(client, SID, { page: 1, page_size: 50 });
    expect(calls[0].url).toBe(`${API_BASE}/sessions/${SID}/messages/`);
    expect(calls[1].url).toBe(`${API_BASE}/sessions/${SID}/messages/?page=1&page_size=50`);
  });

  it("documents: list keeps the slash, upload and embed do not add one", async () => {
    const { client, calls } = setup({});
    await listDocuments(client, { session_id: SID, document_type: "resume" });
    await uploadDocument(client, new Blob(["%PDF-1.4"]), "cv.pdf", {
      document_type: "job_description",
      session_id: SID,
    });
    await getDocument(client, DID);
    await deleteDocument(client, DID);
    await embedDocument(client, DID);
    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual([
      `GET ${API_BASE}/documents/?session_id=${SID}&document_type=resume`,
      `POST ${API_BASE}/documents/upload?document_type=job_description&session_id=${SID}`,
      `GET ${API_BASE}/documents/${DID}`,
      `DELETE ${API_BASE}/documents/${DID}`,
      `POST ${API_BASE}/documents/${DID}/embed`,
    ]);
  });

  it("interview state has no trailing slash", async () => {
    const { client, calls } = setup({});
    await getInterview(client, SID);
    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual([`GET ${API_BASE}/sessions/${SID}/interview`]);
  });

  it("jobs: list keeps the slash", async () => {
    const { client, calls } = setup({});
    await listJobs(client, { status: "pending" });
    await getJob(client, JID);
    expect(calls[0].url).toBe(`${API_BASE}/jobs/?status=pending`);
    expect(calls[1].url).toBe(`${API_BASE}/jobs/${JID}`);
  });

  it("stream targets: chat has a slash on /chat/stream, interview has none", () => {
    expect(chatStreamTarget(SID, "hello")).toEqual({
      method: "POST",
      path: `/sessions/${SID}/chat/stream`,
      json: { content: "hello" },
    });
    expect(interviewStreamTarget(SID, { resume_text: "x".repeat(60) })).toEqual({
      method: "POST",
      path: `/sessions/${SID}/interview`,
      json: { resume_text: "x".repeat(60) },
    });
  });

  it("health and root are served at the origin, not under /api/v1", async () => {
    const { client, calls } = setup({ status: "healthy" });
    await getHealth(client);
    await getRoot(client);
    expect(calls[0].url).toBe("http://api.test/health");
    expect(calls[1].url).toBe("http://api.test/");
  });
});

describe("endpoint bodies", () => {
  it("uploads a multipart body with the file in field `file`", async () => {
    const { client, calls } = setup({});
    await uploadDocument(client, new Blob(["%PDF-1.4"], { type: "application/pdf" }), "cv.pdf", {
      document_type: "resume",
    });
    const body = calls[0].init.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    const file = body.get("file") as File;
    expect(file.name).toBe("cv.pdf");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBeUndefined();
  });

  it("signup omits full_name when not given", async () => {
    const { client, calls } = setup({});
    await signup(client, { email: "a@example.com", password: "password123" });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ email: "a@example.com", password: "password123" });
  });
});
