import Link from "next/link";
import type { ReactNode } from "react";

// Guarded shell for signed-in pages. The auth guard arrives with T7.
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-border bg-surface">
        <nav
          aria-label="Main"
          className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-md"
        >
          <Link href="/" className="font-semibold text-brand">
            InterviewForge
          </Link>
          {/* Placeholder user menu: real menu (name, logout) comes with T7. */}
          <button
            type="button"
            aria-label="Account menu"
            className="flex items-center gap-sm rounded-control px-sm py-xs text-sm text-foreground hover:bg-background"
          >
            <span
              aria-hidden="true"
              className="flex size-7 items-center justify-center rounded-full bg-brand text-xs font-semibold text-brand-foreground"
            >
              G
            </span>
            <span>Guest</span>
          </button>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-md py-lg">
        {children}
      </main>
    </div>
  );
}
