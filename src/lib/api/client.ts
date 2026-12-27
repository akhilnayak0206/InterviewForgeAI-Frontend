import { ApiError, apiErrorFromResponse } from "./errors";

export type HttpMethod = "GET" | "POST" | "DELETE";

export type QueryValue = string | number | boolean | null | undefined;

export type RequestOptions = {
  method?: HttpMethod;
  /** Path after the API prefix, written exactly as docs/API.md writes it (trailing slash included). */
  path: string;
  query?: Record<string, QueryValue>;
  /** Sent as JSON. */
  json?: unknown;
  /** Sent as application/x-www-form-urlencoded (login only). */
  form?: Record<string, string>;
  /** Sent as multipart/form-data (upload). The browser sets the Content-Type. */
  formData?: FormData;
  /** Default true. False for signup and login: no Bearer header, no 401 handling. */
  auth?: boolean;
  /** Resolve against the origin, not the /api/v1 prefix (for `/` and `/health`). */
  root?: boolean;
  signal?: AbortSignal;
};

/** What a streaming (SSE) call needs. T4's `fetchSse` consumes this. */
export type StreamTarget = Pick<RequestOptions, "method" | "path" | "json">;

export type ApiClientOptions = {
  /** Base URL including the API prefix, e.g. `http://127.0.0.1:8000/api/v1`. */
  baseUrl: string;
  /** Returns the stored token, or null when signed out. */
  getToken?: () => string | null;
  /** Called once per 401 response on an authenticated call. The owner clears the token and redirects. */
  onUnauthorized?: () => void;
  /** Injected in tests. Defaults to global fetch. */
  fetch?: typeof fetch;
};

export type ApiClient = {
  readonly baseUrl: string;
  request<T>(options: RequestOptions): Promise<T>;
  /** Absolute URL for a path, with query params. Also used by SSE callers. */
  buildUrl(path: string, query?: Record<string, QueryValue>, root?: boolean): string;
  /** Current token, or null when signed out. Used by SSE callers. */
  getToken(): string | null;
  /** Authorization header for the current token, or an empty object when signed out. */
  authHeaders(): Record<string, string>;
};

export function createApiClient(options: ApiClientOptions): ApiClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));

  function buildUrl(path: string, query?: Record<string, QueryValue>, root = false): string {
    const base = root ? new URL(baseUrl).origin : baseUrl;
    const url = new URL(base + path);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== null && value !== undefined) url.searchParams.set(key, String(value));
    }
    return url.toString();
  }

  function authHeaders(): Record<string, string> {
    const token = options.getToken?.();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  async function request<T>(opts: RequestOptions): Promise<T> {
    const method = opts.method ?? "GET";
    const useAuth = opts.auth !== false;
    const headers: Record<string, string> = { Accept: "application/json" };
    let body: BodyInit | undefined;

    if (opts.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.json);
    } else if (opts.form) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams(opts.form).toString();
    } else if (opts.formData) {
      body = opts.formData;
    }

    if (useAuth) Object.assign(headers, authHeaders());

    const url = buildUrl(opts.path, opts.query, opts.root);

    let res: Response;
    try {
      res = await fetchImpl(url, { method, headers, body, signal: opts.signal });
    } catch (error) {
      if (opts.signal?.aborted) throw error;
      throw new ApiError({ status: 0, message: "Can't reach the server. Check your connection and try again." });
    }

    if (res.status === 401 && useAuth) {
      options.onUnauthorized?.();
    }
    if (!res.ok) {
      throw await apiErrorFromResponse(res);
    }
    if (res.status === 204) {
      return undefined as T;
    }
    const text = await res.text();
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ApiError({ status: res.status, message: "The server sent an unexpected response." });
    }
  }

  return { baseUrl, request, buildUrl, getToken: () => options.getToken?.() ?? null, authHeaders };
}
