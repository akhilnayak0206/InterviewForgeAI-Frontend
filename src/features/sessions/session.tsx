import type { Session, SessionStatus } from "@/lib/api/types";

/** Query keys. Everything about sessions starts with "sessions", so one invalidation covers all of it. */
export const sessionKeys = {
  all: ["sessions"] as const,
  list: () => [...sessionKeys.all, "list"] as const,
  detail: (id: string) => [...sessionKeys.all, "detail", id] as const,
};

const STATUS_LABELS: Record<SessionStatus, string> = {
  draft: "Draft",
  active: "In progress",
  completed: "Completed",
  archived: "Archived",
};

/** The backend accepts blank titles. */
export const sessionTitle = (session: Session) => session.title.trim() || "Untitled Session";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

/** "In progress · Dec 31, 2026" */
export function SessionMeta({ session }: { session: Session }) {
  return (
    <p className="text-sm text-muted">
      {STATUS_LABELS[session.status]} ·{" "}
      <time dateTime={session.created_at}>{dateFormat.format(new Date(session.created_at))}</time>
    </p>
  );
}
