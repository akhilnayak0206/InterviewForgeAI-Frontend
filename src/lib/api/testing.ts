/** Test helper: a fetch double that records every call and answers from a handler. */
export type RecordedCall = { url: string; init: RequestInit };

export function fakeFetch(
  handler: (url: string, init: RequestInit) => Response | Promise<Response>,
): { fetch: typeof fetch; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const impl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const recorded = { url, init: init ?? {} };
    calls.push(recorded);
    return handler(url, recorded.init);
  };
  return { fetch: impl as typeof fetch, calls };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export const API_BASE = "http://api.test/api/v1";
