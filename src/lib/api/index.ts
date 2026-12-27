import { getApiUrl } from "@/lib/config";
import { createApiClient, type ApiClient } from "./client";

/** localStorage key for the login token. Shared with the e2e fixtures. T7 (tokenStore) replaces `readStoredToken`. */
export const TOKEN_KEY = "interviewforge.token";

function readStoredToken(): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

let unauthorizedHandler: (() => void) | undefined;

/** Registered by the auth layer (T7). Called once per 401 on an authenticated call. */
export function setUnauthorizedHandler(handler: (() => void) | undefined): void {
  unauthorizedHandler = handler;
}

/** For authenticated calls that bypass `request()`: the SSE streams. */
export function notifyUnauthorized(): void {
  unauthorizedHandler?.();
}

let client: ApiClient | undefined;

/** App-wide client. Reads NEXT_PUBLIC_API_URL on first use, so a missing config fails at the first call. */
export function getApiClient(): ApiClient {
  client ??= createApiClient({
    baseUrl: getApiUrl(),
    getToken: readStoredToken,
    onUnauthorized: notifyUnauthorized,
  });
  return client;
}

export { ApiError } from "./errors";
export type { FieldErrors } from "./errors";
export type { ApiClient, StreamTarget } from "./client";
