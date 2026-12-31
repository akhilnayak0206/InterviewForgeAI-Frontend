import Link from "next/link";
import type { ReactNode } from "react";
import { AuthGuard } from "@/features/auth/AuthGuard";
import { UserMenu } from "@/features/auth/UserMenu";

// Guarded shell for signed-in pages.
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <div className="flex min-h-full flex-1 flex-col">
        <header className="border-b border-border bg-surface">
          <nav
            aria-label="Main"
            className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-md px-md"
          >
            <Link href="/" className="font-semibold text-brand">
              InterviewForge
            </Link>
            <UserMenu />
          </nav>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-md py-lg">
          {children}
        </main>
      </div>
    </AuthGuard>
  );
}
