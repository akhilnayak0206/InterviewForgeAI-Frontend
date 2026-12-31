"use client";

import { ExpiredNotice } from "./ExpiredNotice";
import { useNewAccount } from "./NewAccount";
import { Notice } from "./Notice";

/** Why the visitor is on /login, if there is something to say. One message at a time. */
export function LoginNotice() {
  const { email } = useNewAccount();
  if (!email) return <ExpiredNotice />;
  return <Notice>Your account was created, but we could not log you in. Enter your password to continue.</Notice>;
}
