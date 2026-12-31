import type { ReactNode } from "react";
import { Button } from "./button";
import { Spinner } from "./spinner";

/** Shown in place of content that is on its way. `label` is for screen readers. */
export function Loading({ label }: { label: string }) {
  return (
    <div className="flex justify-center py-xl text-muted">
      <Spinner label={label} />
    </div>
  );
}

/** Shown in place of content that could not be loaded. Never pass the server's own text: it can be technical. */
export function LoadError({
  title,
  onRetry,
  children,
}: {
  title: ReactNode;
  onRetry: () => void;
  /** Other ways on, next to "Try again". */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-md py-xl text-center">
      <div role="alert">
        {typeof title === "string" ? <p className="font-medium">{title}</p> : title}
        <p className="text-sm text-muted">Check your connection and try again.</p>
      </div>
      <div className="flex flex-wrap justify-center gap-sm">
        <Button onClick={onRetry}>Try again</Button>
        {children}
      </div>
    </div>
  );
}
