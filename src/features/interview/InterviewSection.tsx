"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { StreamingText } from "@/components/ui/streaming-text";
import { NewSessionDialog } from "@/features/sessions/NewSessionDialog";
import type { InterviewRequest, InterviewState } from "@/lib/api/types";
import { currentStep, failureMessage } from "./interview";
import { StartForm } from "./StartForm";
import { useInterview } from "./useInterview";

export function InterviewSection({ sessionId }: { sessionId: string }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { state, loadError, reload, events, turn } = useInterview(sessionId);

  function run(request?: InterviewRequest) {
    headingRef.current?.focus({ preventScroll: true }); // the button is about to disappear
    turn.run(request);
  }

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
              <p className="font-medium">{currentStep(events, state?.status !== "not_started")}</p>
              <p className="text-sm text-muted">This can take a minute. Stay on this tab until it is ready.</p>
            </div>
          </Card>
        ) : !state && !loadError ? (
          <span className="flex justify-center py-xl text-muted">
            <Spinner label={null} />
            <span className="sr-only">Loading your interview</span>
          </span>
        ) : (
          turn.isSuccess && state?.status === "waiting_for_answer" && "Your question is ready."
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
      {state?.status === "waiting_for_answer" && !turn.isPending && <Question state={state} />}
      {state?.status === "completed" && <Report state={state} />}
    </section>
  );
}

function Question({ state }: { state: InterviewState }) {
  return (
    <Card as="section" className="flex flex-col gap-sm p-md">
      <h3 className="text-sm font-medium text-muted">
        Question {state.question_number} of {state.max_questions}
      </h3>
      <div className="wrap-anywhere">
        <StreamingText text={state.current_question ?? ""} isStreaming={false} />
      </div>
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
