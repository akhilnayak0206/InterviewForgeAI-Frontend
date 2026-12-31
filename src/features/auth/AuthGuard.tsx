"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Loading, LoadError } from "@/components/ui/load-state";
import { useAuth } from "@/lib/auth/AuthProvider";
import { tokenStore } from "@/lib/auth/tokenStore";

/** Renders `children` only for a signed-in user. Signed-out visitors go to /login. */
export function AuthGuard({ children }: { children: ReactNode }) {
  const { status, retry, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "signedOut") router.replace(tokenStore.wasExpired() ? "/login?reason=expired" : "/login");
  }, [status, router]);

  if (status === "signedIn") return children;

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-md">
      {status === "error" ? (
        <LoadError title="Could not load your account." onRetry={retry}>
          <Button variant="secondary" onClick={logout}>
            Log out
          </Button>
        </LoadError>
      ) : (
        <Loading label="Loading…" />
      )}
    </main>
  );
}
