import type { ReactNode } from "react";

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="rounded-control border border-border bg-background px-sm py-xs text-sm">
      {children}
    </p>
  );
}
