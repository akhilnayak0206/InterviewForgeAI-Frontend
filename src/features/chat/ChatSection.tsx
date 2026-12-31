"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { MessageList } from "@/features/messages/MessageList";
import { useMessages } from "@/features/messages/useMessages";
import type { Message } from "@/lib/api/types";
import { failureReason, messageProblem, type Turn } from "./chat";
import { useChat } from "./useChat";
import { useFollowEnd } from "./useFollowEnd";

const SUGGESTIONS = [
  "Start with an easy question.",
  "Ask me a hard question about this role.",
  "Give me a coding question and check my answer.",
];

export function ChatSection({ sessionId }: { sessionId: string }) {
  const { messages, error, refetch, ...earlier } = useMessages(sessionId);
  return (
    <section aria-labelledby="chat-heading" className="flex flex-col gap-md">
      <h2 id="chat-heading" className="text-lg font-semibold">
        Chat
      </h2>
      {messages ? (
        <Conversation sessionId={sessionId} messages={messages} earlier={earlier} />
      ) : error ? (
        <div className="flex flex-col items-center gap-md py-lg text-center">
          <div role="alert">
            <p className="font-medium">Could not load your messages.</p>
            <p className="text-sm text-muted">Check your connection and try again.</p>
          </div>
          <Button onClick={() => void refetch()}>Try again</Button>
        </div>
      ) : (
        <div className="flex justify-center py-lg text-muted">
          <Spinner label="Loading messages" />
        </div>
      )}
    </section>
  );
}

function Conversation({
  sessionId,
  messages,
  earlier,
}: {
  sessionId: string;
  messages: Message[];
  earlier: Omit<ReturnType<typeof useMessages>, "messages" | "error" | "refetch">;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const { rows, isPending, stop, send, sendAgain } = useChat(sessionId, messages);
  const followEnd = useFollowEnd(rootRef, formRef);

  const problem = messageProblem(draft);
  const canSend = !isPending && !problem && draft.trim() !== "";

  async function follow(reply: Promise<Turn | undefined>) {
    followEnd();
    setAnnouncement("The interviewer is writing a reply.");
    const ended = await reply;
    // The text as shown, without markdown signs. Read out once, then removed so that it is not found twice.
    const shown = rootRef.current?.querySelector<HTMLElement>("ol > li:last-child .streaming-text");
    const text = ended?.status === "done" ? `Interviewer: ${shown?.innerText ?? ""}` : "";
    setAnnouncement(ended?.status === "stopped" ? "The reply was stopped." : text);
    if (text) setTimeout(() => setAnnouncement((current) => (current === text ? "" : current)), 5_000);
  }

  function submit() {
    if (!canSend) return;
    setDraft("");
    inputRef.current?.focus({ preventScroll: true }); // the Send button is about to be disabled
    void follow(send(draft.trim()));
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey) return;
    // Enter that picks a word in a Japanese or Chinese keyboard. Safari only marks it with 229.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submit();
  }

  return (
    <div ref={rootRef} className="flex flex-col gap-md">
      {rows.length === 0 && !earlier.hasEarlier ? (
        <EmptyState
          title="Talk to the interviewer"
          description="Ask for questions, hints and feedback on your answers. For example:"
        >
          <div className="mt-sm flex flex-wrap justify-center gap-sm">
            {SUGGESTIONS.map((text) => (
              <Button
                key={text}
                variant="secondary"
                onClick={() => {
                  setDraft(text);
                  inputRef.current?.focus();
                }}
              >
                {text}
              </Button>
            ))}
          </div>
        </EmptyState>
      ) : (
        <MessageList
          {...earlier}
          messages={rows.map(({ turn, ...row }, i) => ({
            ...row,
            footer: turn && (
              <TurnNote
                turn={turn}
                answered={row.role === "assistant"}
                inputRef={inputRef}
                onSendAgain={i === rows.length - 1 ? () => void follow(sendAgain(turn)) : undefined}
              />
            ),
          }))}
        />
      )}

      <p role="status" className="sr-only">
        {announcement}
      </p>
      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="sticky bottom-0 flex flex-col gap-sm border-t border-border bg-background py-sm"
      >
        <Textarea
          ref={inputRef}
          label="Your message"
          rows={2}
          className="[&>textarea]:field-sizing-content [&>textarea]:max-h-40 [&>textarea]:resize-none"
          error={problem}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="flex items-center justify-end gap-sm">
          <p className="mr-auto text-sm text-muted">Enter sends, Shift+Enter makes a new line.</p>
          {/* Beside Send, not in its place: the second half of a double click would stop the reply. */}
          {isPending && (
            <PassingButton inputRef={inputRef} onClick={stop}>
              Stop
            </PassingButton>
          )}
          <Button type="submit" disabled={!canSend}>
            Send
          </Button>
        </div>
      </form>
    </div>
  );
}

/** What to know about a reply that did not finish. */
function TurnNote({
  turn,
  answered,
  inputRef,
  onSendAgain,
}: {
  turn: Turn;
  answered: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onSendAgain?: () => void;
}) {
  if (turn.status !== "stopped" && turn.status !== "failed") return null;
  const failed = turn.status === "failed";
  return (
    <div className="flex flex-wrap items-center gap-sm text-sm">
      <p role={failed ? "alert" : undefined} className={failed ? "text-danger" : "text-muted"}>
        {!failed
          ? answered
            ? "Stopped here."
            : "Stopped before the reply began."
          : answered
            ? `The reply broke off here. ${failureReason(turn.error)} To go on, send a new message.`
            : `No reply. ${failureReason(turn.error)}`}
      </p>
      {!answered && onSendAgain && (
        <PassingButton inputRef={inputRef} onClick={onSendAgain}>
          Send again
        </PassingButton>
      )}
    </div>
  );
}

/** A button that can go away while it has the focus. The message field then gets it. */
function PassingButton({
  inputRef,
  onClick,
  children,
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onClick: () => void;
  children: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = ref.current;
    return () => {
      // The field as it is then: it may not be there yet when this button appears.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      if (document.activeElement === button) inputRef.current?.focus({ preventScroll: true });
    };
  }, [inputRef]);
  return (
    <Button ref={ref} variant="secondary" onClick={onClick}>
      {children}
    </Button>
  );
}
