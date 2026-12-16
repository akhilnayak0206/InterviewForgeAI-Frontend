import type { ReactNode } from "react";

// Public pages: a single centred card. No nav bar here.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-lg px-md py-xl">
      <p className="text-xl font-semibold tracking-tight text-brand">InterviewForge</p>
      <main className="w-full max-w-card rounded-card border border-border bg-surface p-xl shadow-sm">
        {children}
      </main>
    </div>
  );
}
