"use client";

import { useQuery } from "@tanstack/react-query";
import { useRef, useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, Textarea } from "@/components/ui/input";
import { documentKeys, documentName, isUnread } from "@/features/documents/document";
import { useDocuments } from "@/features/documents/useDocuments";
import { getApiClient } from "@/lib/api";
import { getDocument } from "@/lib/api/documents";
import type { InterviewRequest } from "@/lib/api/types";
import { failureMessage, resumeProblem } from "./interview";

const OWN_TEXT = "";
const QUESTION_COUNTS = Array.from({ length: 20 }, (_, i) => i + 1);

export function StartForm({
  sessionId,
  error,
  onStart,
}: {
  sessionId: string;
  /** Why the last attempt failed. */
  error: Error | null;
  onStart: (request: InterviewRequest) => void;
}) {
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [count, setCount] = useState(5);
  const [picked, setPicked] = useState<string | null>(null);
  // Per source, so that looking at another resume never throws away what was typed.
  const [edits, setEdits] = useState<Record<string, string>>({});

  const documents = useDocuments(sessionId);
  const resumes = (documents.data ?? []).filter(
    (document) => document.document_type === "resume" && document.status !== "failed" && !isUnread(document),
  );
  const notReady = (documents.data ?? []).filter(({ status }) => status !== "indexed" && status !== "failed");

  const source = picked ?? resumes[0]?.id ?? OWN_TEXT;
  const resumeText = useQuery({
    queryKey: [...documentKeys.all, "text", source],
    queryFn: async () => (await getDocument(getApiClient(), source)).extracted_text ?? "",
    enabled: source !== OWN_TEXT,
    networkMode: "always",
  });
  const text = edits[source] ?? resumeText.data ?? "";

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = resumeProblem(text);
    setProblem(found);
    if (found) textRef.current?.focus();
    else onStart({ resume_text: text.trim(), max_questions: count });
  }

  return (
    <Card>
      <form noValidate onSubmit={submit} className="flex flex-col gap-md p-md">
        <p className="text-sm text-muted">The questions are based on your resume. Check the text before you start.</p>

        {resumes.length > 0 && (
          <Select
            label="Use the text from"
            value={source}
            onChange={(event) => {
              setPicked(event.target.value);
              setProblem(null);
            }}
          >
            {resumes.map((resume) => (
              <option key={resume.id} value={resume.id}>
                {documentName(resume)}
              </option>
            ))}
            <option value={OWN_TEXT}>My own text</option>
          </Select>
        )}

        <Textarea
          ref={textRef}
          label="Resume text"
          rows={12}
          placeholder="Paste your resume here"
          hint="At least 50 characters."
          error={problem}
          value={text}
          onChange={(event) => {
            setPicked(source); // a resume that loads later must not replace this text
            setEdits({ ...edits, [source]: event.target.value });
            setProblem(null);
          }}
        />
        {edits[source] === undefined && resumeText.isLoading && (
          <p role="status" className="text-sm text-muted">
            Getting the text of your resume…
          </p>
        )}
        {(documents.isError && !documents.data) || (resumeText.isError && edits[source] === undefined) ? (
          <div role="alert" className="flex flex-wrap items-center gap-sm text-sm">
            <p>We couldn&apos;t get the text of your resume. You can paste it instead.</p>
            <Button variant="secondary" onClick={() => void (documents.data ? resumeText : documents).refetch()}>
              Load it again
            </Button>
          </div>
        ) : null}

        <Select
          label="Number of questions"
          className="max-w-card"
          value={count}
          onChange={(event) => setCount(Number(event.target.value))}
        >
          {QUESTION_COUNTS.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </Select>

        {notReady.length > 0 && (
          <p className="text-sm wrap-anywhere">
            Not ready yet: {notReady.map(documentName).join(", ")}. The questions may not use{" "}
            {notReady.length === 1 ? "this document" : "these documents"}, but you can start anyway.
          </p>
        )}

        {error && (
          <p role="alert" className="rounded-control border border-danger px-sm py-xs text-sm text-danger">
            The interview did not start. {failureMessage(error)} Your text is still here.
          </p>
        )}
        <Button type="submit" className="self-start">
          {error ? "Try again" : "Start interview"}
        </Button>
      </form>
    </Card>
  );
}
