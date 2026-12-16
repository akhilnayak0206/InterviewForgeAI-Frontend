import type { ReactNode } from "react";

// Bordered surface for panels and cards. Callers add size, padding and width via className.
export function Card({
  children,
  as: Tag = "div",
  className = "",
}: {
  children: ReactNode;
  as?: "div" | "main" | "section";
  className?: string;
}) {
  return <Tag className={`rounded-card border border-border bg-surface ${className}`}>{children}</Tag>;
}
