"use client";

import { useSearchParams } from "next/navigation";

/** Shown on /login?reason=expired. */
export function ExpiredNotice() {
  if (useSearchParams().get("reason") !== "expired") return null;
  return (
    <p role="status" className="rounded-control border border-border bg-background px-sm py-xs text-sm">
      Your session expired. Log in again to continue.
    </p>
  );
}
