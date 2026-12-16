import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";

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
          <Button variant="ghost" aria-label="Account menu">
            <Avatar initial="G" />
            <span>Guest</span>
          </Button>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-md py-lg">
        {children}
      </main>
    </div>
  );
}
