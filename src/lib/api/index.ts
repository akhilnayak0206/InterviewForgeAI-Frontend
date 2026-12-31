import { tokenStore } from "@/lib/auth/tokenStore";
import { getApiUrl } from "@/lib/config";
import { createApiClient, type ApiClient } from "./client";

/** Any 401 on an authenticated call, REST or SSE. Clearing the token makes the route guard redirect to /login. */
export function notifyUnauthorized(): void {
  tokenStore.clear({ expired: true });
}

let client: ApiClient | undefined;

/** App-wide client. Reads NEXT_PUBLIC_API_URL on first use, so a missing config fails at the first call. */
export function getApiClient(): ApiClient {
  client ??= createApiClient({
    baseUrl: getApiUrl(),
    getToken: tokenStore.get,
    onUnauthorized: notifyUnauthorized,
  });
  return client;
}

export { ApiError } from "./errors";
export type { FieldErrors } from "./errors";
export type { ApiClient, StreamTarget } from "./client";
