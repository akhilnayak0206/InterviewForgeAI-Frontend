import type { Document, DocumentStatus, DocumentType } from "@/lib/api/types";

/** Query keys. Everything about documents starts with "documents", so one invalidation covers all of it. */
export const documentKeys = {
  all: ["documents"] as const,
  list: (sessionId: string) => [...documentKeys.all, "list", sessionId] as const,
  detail: (id: string) => [...documentKeys.all, "detail", id] as const,
  /** Mutation key. */
  upload: (sessionId: string) => [...documentKeys.all, "upload", sessionId] as const,
  /** Mutation key. */
  prepare: (sessionId: string) => [...documentKeys.all, "prepare", sessionId] as const,
};

export const TYPE_LABELS: Record<DocumentType, string> = {
  resume: "Resume",
  job_description: "Job description",
};

export const STATUS_LABELS: Record<DocumentStatus, string> = {
  uploading: "Reading",
  uploaded: "Reading",
  extracting: "Reading",
  processed: "Not prepared",
  embedding: "Preparing",
  indexed: "Ready",
  failed: "Couldn't read",
};

export const documentName = (document: Document) => document.original_filename.trim() || "Unnamed file";

export const isUnread = ({ status }: Document) => STATUS_LABELS[status] === "Reading";

/** A document is also `failed` when it was read but could not be prepared. Its text is there then. */
export const couldNotRead = ({ status, error_message }: Document) =>
  status === "failed" && !error_message?.startsWith("Embedding failed:");

const MB = 1024 * 1024;
const MAX_BYTES = 10 * MB;
export const TOO_BIG = "This file is over 10 MB. Choose a smaller one.";

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  // 1023.5 KB and up would round to "1024 KB".
  if (bytes < 1023.5 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

/**
 * The exact type the backend wants. Taken from the file name, because browsers may leave `file.type` empty or add
 * a charset to it, and the backend refuses both.
 */
export function mimeTypeOf(filename: string): "application/pdf" | "text/plain" | null {
  if (/\.pdf$/i.test(filename)) return "application/pdf";
  if (/\.txt$/i.test(filename)) return "text/plain";
  return null;
}

/** Why this file can't be sent, or null when it can. */
export function fileProblem(file: File, type: DocumentType): string | null {
  const mimeType = mimeTypeOf(file.name);
  if (type === "resume" && mimeType !== "application/pdf") return "A resume must be a PDF file.";
  if (!mimeType) return "A job description must be a PDF or .txt file.";
  if (file.size === 0) return "This file is empty. Choose another one.";
  if (file.size > MAX_BYTES) return TOO_BIG;
  return null;
}

/** Backend messages that are fine to show, and what to add to them. Others can contain server paths. */
const KNOWN_FAILURES = new Map([
  [
    "No text could be extracted from this PDF. It may be a scanned document (image-only). Please upload a PDF with selectable text.",
    "",
  ],
  ["PDF is password-protected. Please upload an unprotected PDF.", ""],
  ["Text file is empty.", " Add one with the job description in it."],
]);

/** What to tell the user about a document that was not read, or null when there is nothing to say. */
export function readingProblem(document: Document): string | null {
  // The backend answers an upload only after reading the file, so this only shows when it was stopped halfway, and
  // for password-protected PDFs from before it could handle those.
  if (isUnread(document)) {
    return "If this doesn't change, the file may be password-protected or damaged. Add a copy that opens without a password.";
  }
  if (!couldNotRead(document)) return null;
  const message = document.error_message ?? "";
  const extra = KNOWN_FAILURES.get(message);
  return extra === undefined
    ? "The file may be damaged. Check that it opens on your computer, save a new copy and add that."
    : message + extra;
}

/** The message for a file the backend says is already in this session. */
export function duplicateMessage(file: File, type: DocumentType, documents: Document[] = []): string {
  // The backend compares contents and doesn't say which document matched. The same contents have the same size.
  const sameSize = documents.filter((document) => document.file_size === file.size);
  const match = sameSize.length === 1 ? sameSize[0] : undefined;
  if (match && (couldNotRead(match) || isUnread(match))) {
    return "You already added this file, but it couldn't be read. Add a different copy of it.";
  }
  if (match && match.document_type !== type) {
    return `You already added this file to this session as a ${TYPE_LABELS[match.document_type].toLowerCase()}.`;
  }
  return "You already added this file to this session.";
}
