import { ApiError } from "@/lib/api";

/** Why the request failed, read out by screen readers when it appears. */
export function FormError({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-control border border-danger px-sm py-xs text-sm text-danger">
      {error instanceof ApiError ? error.message : "Something went wrong. Please try again."}
    </p>
  );
}
