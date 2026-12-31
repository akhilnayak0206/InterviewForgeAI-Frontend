"use client";

import { useRef, useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { saveDraft, useDrafts } from "./drafts";
import { answerProblem, failureMessage, type Wanted } from "./interview";

export function AnswerForm({
  sessionId,
  question,
  asked,
  isSending,
  error,
  onSend,
}: {
  sessionId: string;
  question: number;
  asked: string;
  isSending: boolean;
  /** Why the last attempt to send this answer failed. */
  error: Error | null;
  onSend: (wanted: Wanted) => void;
}) {
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const text = useDrafts(sessionId).find((draft) => draft.question === question)?.text ?? "";

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = answerProblem(text);
    setProblem(found);
    if (found) textRef.current?.focus();
    else onSend({ answer: text.trim(), question });
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-md">
      <Textarea
        ref={textRef}
        label="Your answer"
        rows={8}
        readOnly={isSending}
        error={problem}
        value={text}
        onChange={(event) => {
          saveDraft({ sessionId, question, asked, text: event.target.value });
          setProblem(null);
        }}
      />
      {error && !isSending && (
        <p role="alert" className="rounded-control border border-danger px-sm py-xs text-sm text-danger">
          Your answer is not graded yet. {failureMessage(error)} Your text is still here.
        </p>
      )}
      <Button type="submit" loading={isSending} className="self-start">
        {error ? "Try again" : "Send answer"}
      </Button>
    </form>
  );
}
