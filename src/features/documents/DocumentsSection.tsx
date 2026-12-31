"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { moveFocusOut } from "@/lib/moveFocusOut";
import { AddDocument } from "./AddDocument";
import { documentName, formatSize, readingProblem, STATUS_LABELS, TYPE_LABELS } from "./document";
import { DocumentTextDialog } from "./DocumentTextDialog";
import { PREPARATION_TEXT, type SessionDocument } from "./preparation";
import { useDeleteDocument } from "./useDeleteDocument";
import { useDocuments } from "./useDocuments";
import { usePreparation, usePrepareDocument } from "./usePrepareDocument";

export function DocumentsSection({ sessionId }: { sessionId: string }) {
  const { data: documents, error, refetch } = useDocuments(sessionId);
  return (
    <section aria-labelledby="documents-heading" className="flex flex-col gap-md">
      <h2 id="documents-heading" className="text-lg font-semibold">
        Documents
      </h2>
      <AddDocument sessionId={sessionId} documents={documents} />
      {documents ? (
        <DocumentList sessionId={sessionId} documents={documents} />
      ) : error ? (
        <div className="flex flex-col items-center gap-md py-lg text-center">
          <div role="alert">
            <p className="font-medium">Could not load your documents.</p>
            <p className="text-sm text-muted">Check your connection and try again.</p>
          </div>
          <Button onClick={() => void refetch()}>Try again</Button>
        </div>
      ) : (
        <div className="flex justify-center py-lg text-muted">
          <Spinner label="Loading documents" />
        </div>
      )}
    </section>
  );
}

function DocumentList({ sessionId, documents }: { sessionId: string; documents: SessionDocument[] }) {
  if (documents.length === 0) {
    return (
      <EmptyState
        title="No documents yet"
        description="Add your resume and the job description, so the interview can be about your real experience and that job."
      />
    );
  }
  return (
    <ul aria-label="Documents" className="flex flex-col gap-sm">
      {documents.map((document) => (
        <DocumentRow key={document.id} sessionId={sessionId} document={document} />
      ))}
    </ul>
  );
}

function DocumentRow({ sessionId, document }: { sessionId: string; document: SessionDocument }) {
  const rowRef = useRef<HTMLLIElement>(null);
  const [viewing, setViewing] = useState(false);
  const { confirm, dialog } = useConfirm();
  const { mutate, isPending } = useDeleteDocument(sessionId, {
    beforeRemove: () => rowRef.current && moveFocusOut(rowRef.current, rowRef.current.closest("section")?.querySelector("h2")),
  });
  const name = documentName(document);
  const viewRef = useRef<HTMLButtonElement>(null);
  const prepare = usePrepareDocument(sessionId);
  const preparation = usePreparation(sessionId, document);
  const { label, message } = preparation
    ? PREPARATION_TEXT[preparation]
    : { label: STATUS_LABELS[document.status], message: readingProblem(document) };
  const busy = preparation === "running" || preparation === "slow";
  const failed = document.status === "failed" || preparation === "failed" || preparation === "stuck";

  // Next.js keeps this page alive after leaving it. Without this, the dialog would still be open on return.
  useLayoutEffect(() => () => setViewing(false), []);

  async function askToDelete() {
    if (isPending) return;
    const confirmed = await confirm({
      title: `Delete “${name}”?`,
      description: "It will be removed from this session. This cannot be undone.",
      confirmLabel: "Delete document",
      danger: true,
    });
    if (confirmed) mutate(document.id);
  }

  return (
    <li ref={rowRef} className="flex flex-col gap-xs rounded-card border border-border bg-surface p-md">
      <div className="flex items-start justify-between gap-md">
        <p className="line-clamp-2 min-w-0 font-medium wrap-anywhere">{name}</p>
        <p role="status" className={`flex shrink-0 items-center gap-xs text-sm ${failed && !busy ? "text-danger" : "text-muted"}`}>
          {busy && <Spinner label={null} className="size-4" />}
          {label}
        </p>
      </div>
      <p className="text-sm text-muted">
        {TYPE_LABELS[document.document_type]} · {formatSize(document.file_size)}
      </p>
      {message && <p className="text-sm">{message}</p>}
      <div className="mt-xs flex flex-wrap gap-sm">
        <Button
          ref={viewRef}
          variant="secondary"
          aria-label={`View text of ${name}`}
          className="min-h-11"
          onClick={() => setViewing(true)}
        >
          View text
        </Button>
        {/* aria-disabled, not disabled: a disabled button would drop the keyboard focus. */}
        <Button
          variant="secondary"
          aria-label={`Delete ${name}`}
          aria-disabled={isPending}
          className="min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
          onClick={askToDelete}
        >
          {isPending ? "Deleting…" : "Delete"}
        </Button>
        {(preparation === "none" || preparation === "failed") && (
          <Button
            aria-label={preparation === "none" ? `Prepare ${name}` : `Try again to prepare ${name}`}
            className="min-h-11"
            onClick={() => {
              viewRef.current?.focus(); // this button is about to disappear
              prepare(document.id);
            }}
          >
            {preparation === "none" ? "Prepare" : "Try again"}
          </Button>
        )}
      </div>
      {viewing && <DocumentTextDialog document={document} onClose={() => setViewing(false)} />}
      {dialog}
    </li>
  );
}
