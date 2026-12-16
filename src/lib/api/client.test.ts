import { describe, expect, it, vi } from "vitest";
import { createApiClient } from "./client";
import { ApiError } from "./errors";
import { login, signup } from "./auth";
import { createSession, listSessions } from "./sessions";
import { API_BASE, fakeFetch, jsonResponse } from "./testing";

function clientWith(
  handler: Parameters<typeof fakeFetch>[0],
  extra: { getToken?: () => string | null; onUnauthorized?: () => void } = {},
) {
  const fake = fakeFetch(handler);
  const client = createApiClient({ baseUrl: API_BASE, fetch: fake.fetch, ...extra });
  return { client, calls: fake.calls };
}

describe("API client: auth header", () => {
  it("attaches Bearer when a token exists", async () => {
    const { client, calls } = clientWith(() => jsonResponse({ id: "u1" }), { getToken: () => "tok-123" });
    await client.request({ path: "/auth/me" });
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer tok-123");
  });

  it("sends no Authorization header when signed out", async () => {
    const { client, calls } = clientWith(() => jsonResponse({ id: "u1" }), { getToken: () => null });
    await client.request({ path: "/auth/me" });
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });

  it("does not send the token on signup or login", async () => {
    const { client, calls } = clientWith(() => jsonResponse({ access_token: "x", token_type: "bearer" }), {
      getToken: () => "stale-token",
    });
    await login(client, "a@example.com", "password123");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });
});

describe("API client: errors", () => {
  it("maps {detail: string} to ApiError.message", async () => {
    const { client } = clientWith(() => jsonResponse({ detail: "Email already registered" }, 409));
    const err = await signup(client, { email: "a@example.com", password: "password123" }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(409);
    expect(err.message).toBe("Email already registered");
    expect(err.fieldErrors).toBeUndefined();
  });

  it("maps a 422 detail[] to fieldErrors keyed by field", async () => {
    const { client } = clientWith(() =>
      jsonResponse(
        {
          detail: [
            { loc: ["body", "email"], msg: "value is not a valid email address", type: "value_error" },
            { loc: ["body", "password"], msg: "String should have at least 8 characters", type: "string_too_short" },
            { loc: ["body", "password"], msg: "Password must contain a digit", type: "value_error" },
          ],
        },
        422,
      ),
    );
    const err = (await signup(client, { email: "bad", password: "x" }).catch((e) => e)) as ApiError;
    expect(err.status).toBe(422);
    expect(err.message).toBe("value is not a valid email address");
    expect(err.fieldErrors).toEqual({
      email: ["value is not a valid email address"],
      password: ["String should have at least 8 characters", "Password must contain a digit"],
    });
  });

  it("calls onUnauthorized exactly once on a 401", async () => {
    const onUnauthorized = vi.fn();
    const { client } = clientWith(() => jsonResponse({ detail: "Not authenticated" }, 401), {
      getToken: () => "expired",
      onUnauthorized,
    });
    const err = (await client.request({ path: "/sessions/" }).catch((e) => e)) as ApiError;
    expect(err.status).toBe(401);
    expect(err.message).toBe("Not authenticated");
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("does not call onUnauthorized for a wrong-password login", async () => {
    const onUnauthorized = vi.fn();
    const { client } = clientWith(() => jsonResponse({ detail: "Incorrect email or password." }, 401), {
      onUnauthorized,
    });
    const err = (await login(client, "a@example.com", "wrong-pass").catch((e) => e)) as ApiError;
    expect(err.message).toBe("Incorrect email or password.");
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("uses the status when the error body is not JSON", async () => {
    const { client } = clientWith(() => new Response("<html>bad gateway</html>", { status: 502 }));
    const err = (await listSessions(client).catch((e) => e)) as ApiError;
    expect(err.status).toBe(502);
    expect(err.message).toBe("Request failed (502)");
  });

  it("turns a 2xx response with a non-JSON body into ApiError", async () => {
    const { client } = clientWith(() => new Response("<html>proxy</html>", { status: 200 }));
    const err = (await listSessions(client).catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe("The server sent an unexpected response.");
  });

  it("turns a network failure into ApiError with status 0", async () => {
    const client = createApiClient({
      baseUrl: API_BASE,
      fetch: (async () => {
        throw new TypeError("Failed to fetch");
      }) as typeof fetch,
    });
    const err = (await listSessions(client).catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
    expect(err.message).toMatch(/can't reach the server/i);
  });

  it("rethrows an aborted request as-is", async () => {
    const controller = new AbortController();
    const client = createApiClient({
      baseUrl: API_BASE,
      fetch: (async () => {
        controller.abort();
        throw new DOMException("aborted", "AbortError");
      }) as typeof fetch,
    });
    const err = await client.request({ path: "/sessions/", signal: controller.signal }).catch((e) => e);
    expect(err).not.toBeInstanceOf(ApiError);
    expect((err as Error).name).toBe("AbortError");
  });
});

describe("API client: request shape", () => {
  it("login sends a form-encoded body with username and password", async () => {
    const { client, calls } = clientWith(() => jsonResponse({ access_token: "t", token_type: "bearer" }));
    const res = await login(client, "ada@example.com", "s3cret-pass");
    expect(res).toEqual({ access_token: "t", token_type: "bearer" });
    expect(calls[0].url).toBe(`${API_BASE}/auth/login`);
    expect(calls[0].init.method).toBe("POST");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(calls[0].init.body).toBe("username=ada%40example.com&password=s3cret-pass");
  });

  it("signup sends JSON", async () => {
    const { client, calls } = clientWith(() => jsonResponse({ id: "u1" }, 201));
    await signup(client, { email: "a@example.com", password: "password123", full_name: "Ada" });
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      email: "a@example.com",
      password: "password123",
      full_name: "Ada",
    });
  });

  it("returns undefined for a 204 response", async () => {
    const { client } = clientWith(() => new Response(null, { status: 204 }));
    await expect(client.request({ method: "DELETE", path: "/sessions/x" })).resolves.toBeUndefined();
  });

  it("drops undefined and null query params", async () => {
    const { client, calls } = clientWith(() => jsonResponse({ items: [], total: 0, page: 2, page_size: 5 }));
    await client.request({ path: "/jobs/", query: { page: 2, page_size: 5, status: undefined, job_type: null } });
    expect(calls[0].url).toBe(`${API_BASE}/jobs/?page=2&page_size=5`);
  });

  it("avoids a double slash when the base URL ends with one", () => {
    const client = createApiClient({ baseUrl: `${API_BASE}/` });
    expect(client.buildUrl("/sessions/")).toBe(`${API_BASE}/sessions/`);
  });
});

describe("API client: collection URLs keep the documented trailing slash", () => {
  it("creates and lists sessions at /sessions/", async () => {
    const { client, calls } = clientWith(() => jsonResponse({ items: [], total: 0, page: 1, page_size: 20 }));
    await createSession(client, { title: "Backend" });
    await listSessions(client, { page: 1, page_size: 20 });
    expect(calls[0].url).toBe(`${API_BASE}/sessions/`);
    expect(calls[1].url).toBe(`${API_BASE}/sessions/?page=1&page_size=20`);
    expect(new URL(calls[0].url).pathname.endsWith("/")).toBe(true);
    expect(new URL(calls[1].url).pathname.endsWith("/")).toBe(true);
  });
});
