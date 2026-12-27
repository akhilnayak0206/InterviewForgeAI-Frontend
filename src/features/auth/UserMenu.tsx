"use client";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth/AuthProvider";

/** Who is signed in, and the way out. Only rendered inside AuthGuard. */
export function UserMenu() {
  const { user, logout } = useAuth();
  if (!user) return null;
  const name = user.full_name?.trim() || user.email;
  return (
    <div className="flex min-w-0 items-center gap-sm text-sm">
      <Avatar initial={name[0].toUpperCase()} />
      <span className="truncate">{name}</span>
      <Button variant="ghost" className="shrink-0" onClick={logout}>
        Log out
      </Button>
    </div>
  );
}
