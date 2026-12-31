import { ApiError, getApiClient } from "@/lib/api";
import { signup } from "@/lib/api/auth";
import { normalizeEmail } from "./credentials";
import { logIn, type Credentials } from "./logIn";

export type SignUpField = "full_name" | "email" | "password";

/** Creates the account, then logs in. A failed login does not throw: the account exists, so sign-up is not to be retried. */
export async function signUp({ name, email, password }: Credentials & { name: string }): Promise<{ loggedIn: boolean }> {
  await signup(getApiClient(), {
    email: normalizeEmail(email),
    password,
    full_name: name.trim() || undefined,
  });
  try {
    await logIn({ email, password });
    return { loggedIn: true };
  } catch {
    return { loggedIn: false };
  }
}

export const EMAIL_TAKEN = "This email is already registered.";
export const EMAIL_INVALID = "Enter a valid email, like name@example.com.";
export const PASSWORD_SHORT = "This password is too short.";

/** Our own words for the fields the backend rejected. Null when the failure is not about a field. */
export function rejectedFields(error: Error | null): Partial<Record<SignUpField, string>> | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 409) return { email: EMAIL_TAKEN };
  const { full_name, email, password } = error.fieldErrors ?? {};
  if (!full_name && !email && !password) return null;
  return {
    full_name: full_name && "This name is too long.",
    email: email && EMAIL_INVALID,
    password: password && PASSWORD_SHORT,
  };
}
