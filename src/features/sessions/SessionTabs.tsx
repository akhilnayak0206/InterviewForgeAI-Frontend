"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { SESSION_SECTIONS } from "./sections";

export function SessionTabs({ id }: { id: string }) {
  const active = useSelectedLayoutSegment();
  return (
    <nav aria-label="Session" className="flex gap-lg border-b border-border">
      {SESSION_SECTIONS.map(({ segment, label }) => (
        <Link
          key={segment}
          href={`/sessions/${id}/${segment}`}
          aria-current={segment === active ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent py-sm text-sm font-medium text-muted hover:text-foreground aria-[current=page]:border-brand aria-[current=page]:text-foreground"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
