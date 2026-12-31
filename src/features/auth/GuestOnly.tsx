"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/AuthProvider";

/**
 * The opposite of AuthGuard: renders `children` only when signed out. Anyone with a token goes to the dashboard,
 * also when the user could not be loaded: AuthGuard there offers "Try again" and "Log out".
 */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "signedIn" || status === "error") router.replace("/");
  }, [status, router]);

  if (status === "signedOut") return children;

  return (
    <p role="status" className="text-center text-sm text-muted">
      Loading…
    </p>
  );
}
