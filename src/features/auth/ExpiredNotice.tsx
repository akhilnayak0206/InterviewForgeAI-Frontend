"use client";

import { useSearchParams } from "next/navigation";
import { tokenStore } from "@/lib/auth/tokenStore";

/** Shown on /login?reason=expired, and when /login itself found out that the stored token is no longer valid. */
export function ExpiredNotice() {
  const reason = useSearchParams().get("reason");
  if (reason !== "expired" && !tokenStore.wasExpired()) return null;
  return (
    <p role="status" className="rounded-control border border-border bg-background px-sm py-xs text-sm">
      Your session expired. Log in again to continue.
    </p>
  );
}
