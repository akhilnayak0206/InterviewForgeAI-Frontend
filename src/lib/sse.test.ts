import { describe, expect, it } from "vitest";
import { API_BASE, fakeFetch, jsonResponse } from "./api/testing";
import { createApiClient } from "./api/client";
import { ApiError } from "./api/errors";
import { fetchSse } from "./sse";
import { createSseStream } from "./sseStream";

type Event = { type: string; content?: string; detail?: string };

const encode = (text: string) => new TextEncoder().encode(text);
const sse = (...events: Event[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");

function streamOf(...chunks: Array<string | Uint8Array>): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(typeof chunk === "string" ? encode(chunk) : chunk);
      controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

/** A stream the test feeds by hand. Errors like a real fetch body when the signal aborts. */
function openStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      cancelled = true;
    },
  });
  return {
    respond: (init: RequestInit) => {
      init.signal?.addEventListener("abort", () => controller.error(new DOMException("Aborted", "AbortError")));
      return new Response(body);
    },
    push: (text: string) => controller.enqueue(encode(text)),
    fail: () => controller.error(new TypeError("network down")),
    wasCancelled: () => cancelled,
  };
}

async function collect(response: Response): Promise<Event[]> {
  const events: Event[] = [];
  for await (const event of fetchSse<Event>("http://x/", { fetch: fakeFetch(() => response).fetch })) events.push(event);
  return events;
}

const A = { type: "token", content: "Héllo 👋" };
const B = { type: "token", content: "two\n\nlines" };
const DONE = { type: "done" };

describe("fetchSse", () => {
  it("reassembles events however the bytes are split, including inside a character", async () => {
    const bytes = encode(sse(A, B, DONE));
    for (let size = 1; size <= bytes.length; size++) {
      const chunks: Uint8Array[] = [];
      for (let i = 0; i < bytes.length; i += size) chunks.push(bytes.slice(i, i + size));
      expect(await collect(streamOf(...chunks))).toEqual([A, B, DONE]);
    }
  });

  it("emits every event in one chunk", async () => {
    expect(await collect(streamOf(sse(A, B, DONE)))).toEqual([A, B, DONE]);
  });

  it("skips comments and accepts CRLF", async () => {
    expect(await collect(streamOf(': ping\r\n\r\nevent: x\r\ndata: {"type":"done"}\r\n\r\n'))).toEqual([DONE]);
  });

  it("sends a JSON POST with the bearer token", async () => {
    const { fetch, calls } = fakeFetch(() => streamOf(sse(DONE)));
    for await (const event of fetchSse("http://x/", { body: { content: "hi" }, token: "t", fetch })) void event;
    expect(calls[0].init).toMatchObject({
      method: "POST",
      body: '{"content":"hi"}',
      headers: { Authorization: "Bearer t", "Content-Type": "application/json" },
    });
  });

  it("throws ApiError for a non-200, with the backend's message", async () => {
    const error = await collect(jsonResponse({ detail: "Session not found" }, 404)).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, message: "Session not found" });
  });

  it("throws ApiError for malformed JSON and for an unreachable server", async () => {
    await expect(collect(streamOf("data: {nope}\n\n"))).rejects.toBeInstanceOf(ApiError);
    const { fetch } = fakeFetch(() => Promise.reject(new TypeError("fetch failed")));
    await expect(fetchSse("http://x/", { fetch }).next()).rejects.toMatchObject({ name: "ApiError", status: 0 });
  });

  it("cancels the request when the consumer stops early", async () => {
    const source = openStream();
    source.push(sse(A));
    for await (const event of fetchSse("http://x/", { fetch: fakeFetch((_, init) => source.respond(init)).fetch })) {
      expect(event).toEqual(A);
      break;
    }
    expect(source.wasCancelled()).toBe(true);
  });
});

describe("createSseStream (behind useSseStream)", () => {
  const target = { method: "POST" as const, path: "/sessions/1/chat/stream", json: { content: "hi" } };

  /** fetchSse uses global fetch here, as in the app. */
  async function withFetch<R>(fetchImpl: typeof fetch, run: () => Promise<R>): Promise<R> {
    const original = globalThis.fetch;
    globalThis.fetch = fetchImpl;
    try {
      return await run();
    } finally {
      globalThis.fetch = original;
    }
  }
  const client = createApiClient({ baseUrl: API_BASE, getToken: () => "tok" });
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("goes streaming -> done and collects events", async () => {
    const { fetch, calls } = fakeFetch(() => streamOf(sse(A, DONE)));
    const stream = createSseStream<Event>(() => client);
    const seen: string[] = [];
    stream.subscribe(() => seen.push(stream.getState().status));
    const state = await withFetch(fetch, () => stream.start(target));
    expect(state).toEqual({ status: "done", events: [A, DONE], error: null });
    expect(seen[0]).toBe("streaming");
    expect(calls[0].url).toBe(`${API_BASE}/sessions/1/chat/stream`);
    expect(calls[0].init.headers).toMatchObject({ Authorization: "Bearer tok" });
  });

  it("surfaces an error event as ApiError and keeps the partial text", async () => {
    const { fetch } = fakeFetch(() => streamOf(sse(A, { type: "error", detail: "LLM is down" })));
    const state = await withFetch(fetch, () => createSseStream<Event>(() => client).start(target));
    expect(state.status).toBe("error");
    expect(state.error).toBeInstanceOf(ApiError);
    expect(state.error?.message).toBe("LLM is down");
    expect(state.events).toEqual([A]);
  });

  it("abort keeps what arrived and never reports an error", async () => {
    const source = openStream();
    const stream = createSseStream<Event>(() => client);
    await withFetch(fakeFetch((_, init) => source.respond(init)).fetch, async () => {
      const run = stream.start(target);
      source.push(sse(A));
      await tick();
      stream.abort();
      await run;
    });
    expect(stream.getState()).toEqual({ status: "aborted", events: [A], error: null });
  });

  it("reports a stream that is cut off before `done`", async () => {
    const { fetch } = fakeFetch(() => streamOf(sse(A), 'data: {"type":"tok'));
    const state = await withFetch(fetch, () => createSseStream<Event>(() => client).start(target));
    expect(state).toMatchObject({ status: "error", events: [A], error: { status: 0 } });

    const source = openStream();
    const dropped = await withFetch(fakeFetch((_, init) => source.respond(init)).fetch, async () => {
      const run = createSseStream<Event>(() => client).start(target);
      await tick();
      source.fail();
      return run;
    });
    expect(dropped).toMatchObject({ status: "error", error: { name: "ApiError", status: 0 } });
  });

  it("calls the unauthorized handler once on 401", async () => {
    let calls = 0;
    const { fetch } = fakeFetch(() => jsonResponse({ detail: "Not authenticated" }, 401));
    const state = await withFetch(fetch, () => createSseStream<Event>(() => client, () => calls++).start(target));
    expect(state).toMatchObject({ status: "error", error: { status: 401 } });
    expect(calls).toBe(1);
  });

  it("a new start replaces the running stream", async () => {
    const first = openStream();
    const stream = createSseStream<Event>(() => client);
    let n = 0;
    const { fetch } = fakeFetch((_, init) => (n++ === 0 ? first.respond(init) : streamOf(sse(B, DONE))));
    await withFetch(fetch, async () => {
      const old = stream.start(target);
      first.push(sse(A));
      await tick();
      await stream.start(target);
      await old;
    });
    expect(stream.getState()).toEqual({ status: "done", events: [B, DONE], error: null });
  });
});
