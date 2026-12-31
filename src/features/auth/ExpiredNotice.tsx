"use client";

import { useSearchParams } from "next/navigation";
import { tokenStore } from "@/lib/auth/tokenStore";
import { Notice } from "./Notice";

/** Shown on /login?reason=expired, and when /login itself found out that the stored token is no longer valid. */
export function ExpiredNotice() {
  const reason = useSearchParams().get("reason");
  if (reason !== "expired" && !tokenStore.wasExpired()) return null;
  return <Notice>Your session expired. Log in again to continue.</Notice>;
}
