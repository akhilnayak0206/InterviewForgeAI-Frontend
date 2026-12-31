"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { ApiError } from "@/lib/api";
import type { Document, DocumentType } from "@/lib/api/types";
import { duplicateMessage, fileProblem, TOO_BIG, TYPE_LABELS } from "./document";
import { useUploadDocument, type Upload } from "./useDocuments";

const CHOOSE_TYPE = "First choose if this is your resume or a job description.";

export function AddDocument({ sessionId, documents }: { sessionId: string; documents?: Document[] }) {
  const [type, setType] = useState<DocumentType | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { uploading, start, reset, error, variables, data: added } = useUploadDocument(sessionId);

  function add(files: FileList | null) {
    if (uploading || !files?.length) return;
    reset();
    const file = files[0];
    const found = !type ? CHOOSE_TYPE : files.length > 1 ? "Add one file at a time." : fileProblem(file, type);
    setProblem(found);
    if (type && !found) start({ file, type });
  }

  // Resume and job description are easy to mix up, so the next file needs a new choice.
  const [lastAdded, setLastAdded] = useState(added);
  if (added !== lastAdded) {
    setLastAdded(added);
    if (added && type === added.document_type) setType(null);
  }

  // The whole page takes drops: next to a small drop area the browser would open the file and leave the app.
  const onDrag = useEffectEvent((event: DragEvent) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    if (event.type === "dragleave" && event.relatedTarget) return; // still inside the page
    setDragging(event.type === "dragover");
    if (event.type === "drop") add(event.dataTransfer.files);
  });
  useEffect(() => {
    const listener = (event: DragEvent) => onDrag(event);
    const events = ["dragover", "dragleave", "drop"] as const;
    for (const name of events) window.addEventListener(name, listener);
    return () => {
      for (const name of events) window.removeEventListener(name, listener);
    };
  }, []);

  function retry(upload: Upload) {
    inputRef.current?.focus(); // the button is about to disappear
    start(upload);
  }

  return (
    <Card className={`flex flex-col gap-md p-md ${dragging ? "border-brand outline-2 outline-brand" : ""}`}>
      <fieldset>
        <legend className="text-sm font-medium">What are you adding?</legend>
        <div className="mt-xs flex flex-wrap gap-x-lg gap-y-xs">
          {(["resume", "job_description"] as const).map((value) => (
            <label key={value} className="flex items-center gap-sm py-xs text-sm">
              <input
                type="radio"
                name="document-type"
                checked={type === value}
                onChange={() => {
                  setType(value);
                  setProblem(null);
                }}
                className="size-4 accent-brand dark:scheme-dark"
              />
              {TYPE_LABELS[value]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col items-center gap-sm rounded-control border border-dashed border-field px-md py-lg text-center">
        {/* aria-disabled, not disabled: a disabled input would lose keyboard focus during the upload. */}
        <label
          className={`relative rounded-control border border-transparent bg-brand px-md py-sm text-sm font-medium text-brand-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand ${uploading ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:opacity-90"}`}
        >
          Choose a file
          <input
            ref={inputRef}
            type="file"
            accept={type === "resume" ? ".pdf" : ".pdf,.txt"}
            aria-describedby="document-rules"
            aria-disabled={uploading ? true : undefined}
            className="sr-only"
            onClick={(event) => {
              if (type && !uploading) return;
              event.preventDefault();
              if (!uploading) {
                reset();
                setProblem(CHOOSE_TYPE);
              }
            }}
            onChange={(event) => {
              add(event.target.files);
              event.target.value = ""; // so the same file can be picked again
            }}
          />
        </label>
        <p className="text-sm text-muted">or drop it anywhere on this page</p>
        <p id="document-rules" className="text-sm text-muted">
          Resume: PDF. Job description: PDF or .txt. Up to 10 MB.
        </p>
      </div>

      <div role="status" className="text-sm wrap-anywhere empty:hidden">
        {uploading ? (
          <span className="flex items-center gap-sm text-muted">
            <Spinner label={null} className="size-4 shrink-0" />
            <span>
              Adding {uploading.file.name} ({TYPE_LABELS[uploading.type].toLowerCase()})…
            </span>
          </span>
        ) : (
          added &&
          (!documents || documents.some(({ id }) => id === added.id)) && // not deleted since
          (added.status === "failed"
            ? `${added.original_filename} was added, but we couldn't read it. The list below says why.`
            : `${added.original_filename} was added.`)
        )}
      </div>

      {problem && <Alert message={problem} />}
      {error && variables && !uploading && (
        <UploadError error={error} upload={variables} documents={documents} onRetry={() => retry(variables)} />
      )}
    </Card>
  );
}

function UploadError({
  error,
  upload: { file, type },
  documents,
  onRetry,
}: {
  error: Error;
  upload: Upload;
  documents?: Document[];
  onRetry: () => void;
}) {
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 409) return <Alert filename={file.name} message={duplicateMessage(file, type, documents)} />;
  if (status === 413) return <Alert filename={file.name} message={TOO_BIG} />;
  if (status === 400) {
    return <Alert filename={file.name} message="This doesn't look like a valid file. Check that it opens on your computer." />;
  }
  return (
    <div className="flex flex-col items-start gap-sm">
      <Alert
        filename={file.name}
        message={
          status === 0
            ? "We couldn't reach the server, so this file may not have been added. Check your connection and try again."
            : "Something went wrong on the server, so this file may not have been added. Try again."
        }
      />
      <Button variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

function Alert({ filename, message }: { filename?: string; message: string }) {
  return (
    <div role="alert" className="w-full rounded-control border border-danger px-sm py-xs text-sm text-danger wrap-anywhere">
      {filename && <p className="line-clamp-2 font-medium">{filename}</p>}
      <p>{message}</p>
    </div>
  );
}
