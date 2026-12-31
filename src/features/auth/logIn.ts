import { getApiClient } from "@/lib/api";
import { login } from "@/lib/api/auth";
import { tokenStore } from "@/lib/auth/tokenStore";
import { normalizeEmail } from "./credentials";

export type Credentials = { email: string; password: string };

/** Logs in and stores the token. AuthProvider then loads the user, and GuestOnly moves on to the dashboard. */
export async function logIn({ email, password }: Credentials): Promise<void> {
  const { access_token } = await login(getApiClient(), normalizeEmail(email), password);
  tokenStore.set(access_token);
}
