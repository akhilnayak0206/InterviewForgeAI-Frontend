"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import type { Document } from "@/lib/api/types";
import { AddDocument } from "./AddDocument";
import { documentName, formatSize, readingProblem, STATUS_LABELS, TYPE_LABELS } from "./document";
import { useDocuments } from "./useDocuments";

export function DocumentsSection({ sessionId }: { sessionId: string }) {
  const { data: documents, error, refetch } = useDocuments(sessionId);
  return (
    <section aria-labelledby="documents-heading" className="flex flex-col gap-md">
      <h2 id="documents-heading" className="text-lg font-semibold">
        Documents
      </h2>
      <AddDocument sessionId={sessionId} documents={documents} />
      {documents ? (
        <DocumentList documents={documents} />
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

function DocumentList({ documents }: { documents: Document[] }) {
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
        <DocumentRow key={document.id} document={document} />
      ))}
    </ul>
  );
}

function DocumentRow({ document }: { document: Document }) {
  const problem = readingProblem(document);
  return (
    <li className="flex flex-col gap-xs rounded-card border border-border bg-surface p-md">
      <div className="flex items-start justify-between gap-md">
        <p className="line-clamp-2 min-w-0 font-medium wrap-anywhere">{documentName(document)}</p>
        <p className={`shrink-0 text-sm ${document.status === "failed" ? "text-danger" : "text-muted"}`}>
          {STATUS_LABELS[document.status]}
        </p>
      </div>
      <p className="text-sm text-muted">
        {TYPE_LABELS[document.document_type]} · {formatSize(document.file_size)}
      </p>
      {problem && <p className="text-sm">{problem}</p>}
    </li>
  );
}
