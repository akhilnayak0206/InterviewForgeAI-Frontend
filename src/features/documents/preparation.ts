import type { Document, Job } from "@/lib/api/types";
import { couldNotRead, isUnread } from "./document";

/** Where a document that was read stands on its way into the interview. `slow` is `running` for longer than usual. */
export type Preparation = "none" | "running" | "slow" | "failed" | "stuck";

/** `preparation` is null when there is nothing to prepare: the file is ready, or was not read. */
export type SessionDocument = Document & { preparation: Preparation | null };

const SLOW_AFTER = 30_000;
/** The backend stops an attempt after 5 minutes, so nothing new for this long means that nothing will come. */
const GIVE_UP_AFTER = 10 * 60_000;

/** Still working or waiting for its next attempt. A `failed` job is tried again by itself; `dead` is the end. */
export function isActive(job: Job, now = Date.now()): boolean {
  const unfinished = job.status === "pending" || job.status === "running" || job.status === "failed";
  return unfinished && now - Date.parse(job.started_at ?? job.created_at) < GIVE_UP_AFTER;
}

/**
 * Adds how the preparation is going, from the document's newest job. The document alone doesn't tell: it stays
 * `processed` while waiting, and is `failed` between two attempts. Here it is `embedding` for all of that time.
 */
export function withPreparation(document: Document, job?: Job, now = Date.now()): SessionDocument {
  const { status } = document;
  if (status === "indexed" || isUnread(document) || couldNotRead(document)) return { ...document, preparation: null };

  const began = Date.parse(job ? job.created_at : document.updated_at);
  const active = job ? isActive(job, now) : status === "embedding" && now - began < GIVE_UP_AFTER;
  if (active) return { ...document, status: "embedding", preparation: now - began < SLOW_AFTER ? "running" : "slow" };
  if (status === "embedding") return { ...document, preparation: "stuck" }; // the backend refuses to start it again
  return { ...document, preparation: job || status === "failed" ? "failed" : "none" };
}

/** How long to wait before looking again, or false when nothing is going on or the server stopped answering. */
export function pollInterval(documents: SessionDocument[] = [], loadedAt = Date.now()): number | false {
  if (Date.now() - loadedAt > GIVE_UP_AFTER) return false;
  if (documents.some(({ preparation }) => preparation === "running")) return 2_000;
  return documents.some(({ preparation }) => preparation === "slow") && 5_000;
}

const PRACTISE_ANYWAY = "You can still practise: start the interview and paste your resume text there.";

export const PREPARATION_TEXT: Record<Preparation, { label: string; message: string }> = {
  none: { label: "Not prepared", message: "Prepare this document so that the interview can use it." },
  running: { label: "Preparing", message: "Getting this document ready for the interview." },
  slow: {
    label: "Preparing",
    message: "This is taking longer than expected. You can leave this page and come back later.",
  },
  failed: {
    label: "Couldn't prepare",
    message: `We read this document, but couldn't get it ready for the interview. Try again. ${PRACTISE_ANYWAY}`,
  },
  stuck: {
    label: "Couldn't prepare",
    message: `Getting this document ready stopped halfway. Delete it and add the file again. ${PRACTISE_ANYWAY}`,
  },
};
