import { ApiError, apiErrorFromResponse } from "./api/errors";

export type FetchSseOptions = {
  method?: "GET" | "POST";
  /** Sent as JSON. */
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
  /** Injected in tests. Defaults to global fetch. */
  fetch?: typeof fetch;
};

/** The payload of one SSE block (`data:` lines joined), or null for comments and keep-alives. */
function blockData(block: string): string | null {
  const lines = block
    .split(/\r\n|\r|\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""));
  return lines.length > 0 ? lines.join("\n") : null;
}

function parseBlock<T>(block: string, status: number): T | null {
  const data = blockData(block);
  if (data === null) return null;
  try {
    return JSON.parse(data) as T;
  } catch {
    throw new ApiError({ status, message: "The server sent an unexpected response." });
  }
}

/**
 * Reads a `text/event-stream` response and yields each event's parsed JSON. Uses fetch, not EventSource,
 * because our streams are POST requests with an Authorization header.
 *
 * - Non-200 and network failures throw `ApiError`.
 * - `{type:"error"}` events are yielded like any other; `useSseStream` turns them into an `ApiError`.
 * - Aborting `signal` ends the generator quietly. Leaving the loop early cancels the request.
 */
export async function* fetchSse<T>(url: string, options: FetchSseOptions = {}): AsyncGenerator<T, void, undefined> {
  const { method = "POST", body, token, signal, fetch: fetchImpl = fetch } = options;
  const headers: Record<string, string> = { Accept: "text/event-stream" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const res = await fetchImpl(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
    if (!res.ok) throw await apiErrorFromResponse(res);
    if (!res.body) throw new ApiError({ status: res.status, message: "The server sent an unexpected response." });

    reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (signal?.aborted) return;
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });

      const blocks = buffer.split(/\r\n\r\n|\n\n/);
      // The last piece has no closing blank line yet: keep it, or drop it if the stream was cut off there.
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        const event = parseBlock<T>(block, res.status);
        if (event === null) continue;
        yield event;
        if (signal?.aborted) return;
      }
      if (done) return;
    }
  } catch (error) {
    if (signal?.aborted) return;
    if (error instanceof ApiError) throw error;
    throw new ApiError({ status: 0, message: "The connection was lost. Check your connection and try again." });
  } finally {
    // Also runs when the consumer breaks out of the loop: stop the server from streaming to nobody.
    await reader?.cancel().catch(() => {});
  }
}
