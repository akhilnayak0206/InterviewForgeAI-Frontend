import type { ApiClient } from "./client";
import type { SignupRequest, TokenResponse, User } from "./types";

/** POST /auth/signup. Returns the user, not a token: log in afterwards. */
export function signup(client: ApiClient, body: SignupRequest): Promise<User> {
  return client.request<User>({ method: "POST", path: "/auth/signup", json: body, auth: false });
}

/** POST /auth/login. Form-encoded, field `username` = email. */
export function login(client: ApiClient, email: string, password: string): Promise<TokenResponse> {
  return client.request<TokenResponse>({
    method: "POST",
    path: "/auth/login",
    form: { username: email, password },
    auth: false,
  });
}

/** GET /auth/me */
export function me(client: ApiClient): Promise<User> {
  return client.request<User>({ path: "/auth/me" });
}

/** GET /users/{user_id}. Returns 403 unless it is the caller; prefer `me`. */
export function getUser(client: ApiClient, userId: string): Promise<User> {
  return client.request<User>({ path: `/users/${encodeURIComponent(userId)}` });
}
