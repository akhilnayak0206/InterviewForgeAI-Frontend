"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ApiError } from "@/lib/api";
import type { Document } from "@/lib/api/types";
import { documentName, readingProblem } from "./document";
import { useDocumentDetail } from "./useDocuments";

/** Open while mounted. Shows the text the app read from a document. */
export function DocumentTextDialog({ document, onClose }: { document: Document; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const { data, error, refetch } = useDocumentDetail(document.id);

  useEffect(() => {
    // Already open when Strict Mode runs the effect twice.
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  function retry() {
    closeRef.current?.focus(); // the button is about to disappear
    void refetch();
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      closedby="any"
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-3xl flex-col rounded-card border border-border bg-surface text-foreground backdrop:bg-black/50 open:flex"
    >
      <div className="flex items-start justify-between gap-md border-b border-border p-md">
        <h2 id={headingId} className="line-clamp-2 min-w-0 text-lg font-semibold wrap-anywhere">
          {documentName(document)}
        </h2>
        <Button ref={closeRef} variant="secondary" className="shrink-0" onClick={() => ref.current?.close()}>
          Close
        </Button>
      </div>
      {data?.extracted_text?.trim() ? (
        // Focusable, so the arrow keys can scroll it.
        <div
          role="region"
          aria-label="Text of the document"
          tabIndex={0}
          dir="auto"
          className="min-h-0 overflow-y-auto overscroll-contain p-md text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere -outline-offset-2!"
        >
          {data.extracted_text}
        </div>
      ) : data ? (
        <p className="p-md text-sm">{readingProblem(data) ?? "We found no text in this document."}</p>
      ) : error ? (
        <div className="flex flex-col items-start gap-md p-md text-sm">
          {error instanceof ApiError && error.status === 404 ? (
            <p role="alert">This document has been deleted.</p>
          ) : (
            <>
              <p role="alert">Could not load the text. Check your connection and try again.</p>
              <Button onClick={retry}>Try again</Button>
            </>
          )}
        </div>
      ) : (
        <div className="flex justify-center p-lg text-muted">
          <Spinner label="Loading the text" />
        </div>
      )}
    </dialog>
  );
}
