import type { ReactNode } from "react";

// Dashed placeholder shown when a list has no items yet. Optional children render a call to action.
export function EmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-xs rounded-card border border-dashed border-border bg-surface px-md py-xl text-center">
      <p className="font-medium">{title}</p>
      <p className="text-sm text-muted">{description}</p>
      {children}
    </div>
  );
}
