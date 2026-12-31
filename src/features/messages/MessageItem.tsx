"use client";

import { useId, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { StreamingText } from "@/components/ui/streaming-text";
import type { Message } from "@/lib/api/types";

const timeFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

/** My own text from about a resume on. The interviewer's from far more: a final report is 4,000 to 5,000 long. */
const isLong = ({ role, content }: Message) =>
  role === "user" ? content.length > 2000 || content.split("\n").length > 20 : content.length > 8000;

export type ShownMessage = Message & {
  /** For the list, when a message gets its real id later. */
  key?: string;
  /** The text is still arriving. */
  isStreaming?: boolean;
  /** Shown under the text. */
  footer?: ReactNode;
};

/** One message in a MessageList: who said it, when, and the text. */
export function MessageItem({ message }: { message: ShownMessage }) {
  const { isStreaming = false } = message;
  const itemRef = useRef<HTMLLIElement>(null);
  const textId = useId();
  const [showAll, setShowAll] = useState(isStreaming); // a reply that was read while it arrived stays open
  const mine = message.role === "user";
  const long = !isStreaming && isLong(message);
  const shortened = long && !showAll;

  function toggle() {
    flushSync(() => setShowAll(!showAll));
    // The end of the message was on screen. Without this, "Show less" would leave the reader far below it.
    if (showAll) itemRef.current?.scrollIntoView({ block: "nearest" });
  }

  // Tabbing to a link or button in the hidden part must not leave the focus out of sight.
  function showFocused(event: FocusEvent<HTMLElement>) {
    if (!shortened || !event.target.matches(":focus-visible")) return;
    flushSync(() => setShowAll(true));
    event.target.scrollIntoView({ block: "nearest" });
  }

  return (
    <li
      ref={itemRef}
      className={`flex w-full max-w-3xl flex-col gap-xs rounded-card border p-md ${
        mine ? "self-end border-brand/30 bg-brand/10 sm:w-fit sm:max-w-2xl" : "border-border bg-surface"
      }`}
    >
      <p className="text-sm text-muted">
        <span className="font-medium text-foreground">{mine ? "You" : "Interviewer"}</span> ·{" "}
        <time dateTime={message.created_at}>{timeFormat.format(new Date(message.created_at))}</time>
      </p>
      <div
        id={textId}
        onFocus={showFocused}
        className={`min-w-0 wrap-break-word ${
          shortened ? "max-h-64 overflow-clip mask-[linear-gradient(black_70%,transparent)]" : ""
        }`}
      >
        {!message.content.trim() ? (
          <p className="text-muted italic">{isStreaming ? "Writing…" : "Empty message"}</p>
        ) : mine ? (
          <p className="whitespace-pre-wrap">{message.content}</p>
        ) : (
          <StreamingText text={message.content} isStreaming={isStreaming} />
        )}
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={showAll}
          aria-controls={textId}
          onClick={toggle}
          className="self-start py-xs text-sm font-medium text-brand hover:underline"
        >
          {showAll ? "Show less" : "Show all"}
        </button>
      )}
      {message.footer}
    </li>
  );
}
