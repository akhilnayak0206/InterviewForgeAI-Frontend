"use client";

import { useEffect, useLayoutEffect, useRef, useState, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { StreamingText } from "@/components/ui/streaming-text";
import { NewSessionDialog } from "@/features/sessions/NewSessionDialog";
import type { InterviewState } from "@/lib/api/types";
import { AnswerForm } from "./AnswerForm";
import { isUnsent, saveDraft, useDrafts, type Draft } from "./drafts";
import { currentStep, failureMessage, type Wanted } from "./interview";
import { StartForm } from "./StartForm";
import { useInterview } from "./useInterview";

export function InterviewSection({ sessionId }: { sessionId: string }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLHeadingElement>(null);
  const { state, loadError, reload, events, turn } = useInterview(sessionId);
  const drafts = useDrafts(sessionId);
  const question = state?.status === "waiting_for_answer" ? state.question_number : undefined;
  // Written for a question that got answered some other way, for example in a second window.
  const leftover = drafts.filter((draft) => isUnsent(draft) && draft.question !== question);
  const lastWritten = drafts.findLast(({ text }) => text.trim() !== "");

  function run(wanted?: Wanted) {
    headingRef.current?.focus(); // the button is about to disappear, and the progress shows under the heading
    turn.run(wanted);
  }

  // Go on to the new feedback, unless the user went somewhere else while waiting.
  useEffect(() => {
    if (turn.isSuccess && document.activeElement === headingRef.current) feedbackRef.current?.focus();
  }, [turn.isSuccess]);

  return (
    <section aria-labelledby="interview-heading" className="flex flex-col gap-md">
      <h2 ref={headingRef} id="interview-heading" tabIndex={-1} className="self-start text-lg font-semibold">
        Interview
      </h2>

      <div role="status" className={turn.isPending || (!state && !loadError) ? "" : "sr-only"}>
        {turn.isPending ? (
          <Card className="flex items-center gap-md p-md">
            <Spinner label={null} className="size-5 shrink-0 text-brand" />
            <div>
              <p className="font-medium">{state && currentStep(events, state)}</p>
              <p className="text-sm text-muted">This can take a minute. Stay on this tab until it is ready.</p>
            </div>
          </Card>
        ) : !state && !loadError ? (
          <span className="flex justify-center py-xl text-muted">
            <Spinner label={null} />
            <span className="sr-only">Loading your interview</span>
          </span>
        ) : (
          turn.isSuccess && state && readyMessage(state)
        )}
      </div>

      {!state && loadError && !turn.isPending && (
        <Problem
          title="We couldn't load your interview"
          description="The server is not responding properly. Check your connection and try again."
          action="Try again"
          onAction={() => void reload()}
        />
      )}

      {/* Hidden, not removed, during a turn: if it fails before the server saved the text, it is still here. */}
      {state?.status === "not_started" && (
        <div hidden={turn.isPending}>
          <StartForm sessionId={sessionId} error={turn.error} onStart={run} />
        </div>
      )}
      {state?.status === "interrupted" && !turn.isPending && (
        <Problem
          title="Your interview was interrupted"
          description={`${failureMessage(turn.error)} Everything you sent is saved, so it continues where it stopped.`}
          action={turn.error ? "Try again" : "Continue"}
          onAction={() => run()}
        />
      )}
      {state?.status === "interrupted" && lastWritten && <WrittenAnswer draft={lastWritten} />}
      {(state?.status === "waiting_for_answer" || state?.status === "completed") && !turn.isPending && (
        <>
          {leftover.map((draft) => (
            <WrittenAnswer
              key={draft.question}
              draft={draft}
              note="This question is already answered, maybe in another window. Copy your text if you still need it."
              onRemove={() => {
                headingRef.current?.focus();
                saveDraft({ ...draft, text: "" });
              }}
            />
          ))}
          {state.previous_feedback && <Feedback state={state} headingRef={feedbackRef} />}
        </>
      )}
      {/* Stays during a turn, so the answer can be read while it is graded. */}
      {state?.status === "waiting_for_answer" && (
        <Card as="section" className="flex flex-col gap-md p-md">
          <h3 className="text-sm font-medium text-muted">
            Question {state.question_number} of {state.max_questions}
          </h3>
          <div className="wrap-anywhere">
            <StreamingText text={state.current_question ?? ""} isStreaming={false} />
          </div>
          <AnswerForm
            key={state.question_number}
            sessionId={sessionId}
            question={state.question_number ?? 0}
            asked={state.current_question ?? ""}
            isSending={turn.isPending}
            error={turn.question === state.question_number ? turn.error : null}
            onSend={run}
          />
        </Card>
      )}
      {state?.status === "completed" && <Report state={state} />}
    </section>
  );
}

function readyMessage(state: InterviewState): string | null {
  if (state.status === "completed") return "Your report is ready.";
  if (state.status !== "waiting_for_answer") return null;
  return state.previous_feedback ? "Your feedback and the next question are ready." : "Your question is ready.";
}

function Feedback({ state, headingRef }: { state: InterviewState; headingRef: Ref<HTMLHeadingElement> }) {
  return (
    <Card as="section" className="flex flex-col gap-md p-md">
      <div className="flex flex-wrap items-baseline justify-between gap-sm">
        <h3 ref={headingRef} tabIndex={-1} className="font-semibold">
          Feedback on your last answer
        </h3>
        <p className="font-medium">Score: {state.previous_score ?? 0} out of 100</p>
      </div>
      <div className="wrap-anywhere">
        <StreamingText text={state.previous_feedback ?? ""} isStreaming={false} />
      </div>
    </Card>
  );
}

/** An answer that can no longer be changed here. */
function WrittenAnswer({ draft, note, onRemove }: { draft: Draft; note?: string; onRemove?: () => void }) {
  return (
    <Card as="section" className="flex flex-col items-start gap-sm p-md">
      <h3 className="font-semibold">Your answer to question {draft.question}</h3>
      {note && <p className="text-sm">{note}</p>}
      <div className="text-sm wrap-anywhere text-muted">
        <StreamingText text={draft.asked} isStreaming={false} />
      </div>
      <p className="text-sm wrap-anywhere whitespace-pre-wrap">{draft.text}</p>
      {onRemove && (
        <Button variant="secondary" onClick={onRemove}>
          Remove this text
        </Button>
      )}
    </Card>
  );
}

function Report({ state }: { state: InterviewState }) {
  const [creating, setCreating] = useState(false);
  // Next.js keeps this page alive after leaving it. Without this, the dialog would still be open on return.
  useLayoutEffect(() => () => setCreating(false), []);

  return (
    <div className="flex flex-col gap-md">
      <Card as="section" className="flex flex-col gap-md p-md">
        <div className="flex flex-wrap items-baseline justify-between gap-sm">
          <h3 className="font-semibold">Your report</h3>
          <p className="text-sm text-muted">Average score: {state.average_score ?? 0} out of 100</p>
        </div>
        <div className="wrap-anywhere">
          {state.final_report?.trim() ? (
            <StreamingText text={state.final_report} isStreaming={false} />
          ) : (
            <p className="text-sm text-muted">The report has no text.</p>
          )}
        </div>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <p className="text-sm text-muted">This interview is finished. To practise again, start a new session.</p>
        <Button onClick={() => setCreating(true)}>New session</Button>
      </div>
      {creating && <NewSessionDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function Problem({
  title,
  description,
  action,
  onAction,
}: {
  title: string;
  description: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <Card className="flex flex-col items-start gap-md p-md">
      <div role="alert">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted">{description}</p>
      </div>
      <Button onClick={onAction}>{action}</Button>
    </Card>
  );
}
