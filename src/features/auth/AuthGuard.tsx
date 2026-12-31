"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth/AuthProvider";
import { tokenStore } from "@/lib/auth/tokenStore";

/** Renders `children` only for a signed-in user. Signed-out visitors go to /login. */
export function AuthGuard({ children }: { children: ReactNode }) {
  const { status, error, retry, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "signedOut") router.replace(tokenStore.wasExpired() ? "/login?reason=expired" : "/login");
  }, [status, router]);

  if (status === "signedIn") return children;

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-md px-md text-center">
      {status === "error" ? (
        <>
          <p role="alert">{error?.message}</p>
          <div className="flex gap-sm">
            <Button onClick={retry}>Try again</Button>
            <Button variant="ghost" onClick={logout}>
              Log out
            </Button>
          </div>
        </>
      ) : (
        <p role="status" className="text-sm text-muted">
          Loading…
        </p>
      )}
    </main>
  );
}
