"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { Message } from "@/lib/api/types";
import { MessageItem } from "./MessageItem";

type Props = {
  /** Oldest first. */
  messages: Message[];
  hasEarlier: boolean;
  isLoadingEarlier: boolean;
  loadEarlierFailed: boolean;
  loadEarlier: () => void;
};

/** A conversation. Earlier messages are added above without moving what is on screen. */
export function MessageList({ messages, hasEarlier, isLoadingEarlier, loadEarlierFailed, loadEarlier }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const earlierRef = useRef<HTMLButtonElement>(null);
  const firstRef = useRef<{ id: string; offset: number; wasLoading: boolean } | null>(null);
  const firstBefore = useRef<string | null>(null);

  const itemOf = (id: string) => listRef.current?.children[messages.findIndex((message) => message.id === id)];

  // Loading earlier messages scrolls by as much as the message that was first has moved down. Browsers don't do this
  // at the top of a page, and some never do. Where they do, it is off until just after, or it would happen twice.
  useLayoutEffect(() => {
    if (!isLoadingEarlier) return;
    const page = document.documentElement;
    page.style.overflowAnchor = "none";
    return () => {
      requestAnimationFrame(() => requestAnimationFrame(() => (page.style.overflowAnchor = "")));
    };
  }, [isLoadingEarlier]);
  useLayoutEffect(() => {
    const offsetOf = (item: Element) =>
      item.getBoundingClientRect().top - rootRef.current!.getBoundingClientRect().top;
    const before = firstRef.current;
    const item = before?.wasLoading && itemOf(before.id);
    if (before && item) window.scrollBy({ top: offsetOf(item) - before.offset, behavior: "instant" });
    const first = listRef.current!.firstElementChild;
    firstRef.current = first && { id: messages[0].id, offset: offsetOf(first), wasLoading: isLoadingEarlier };
  });

  // The button is disabled while loading, which drops keyboard focus. Put it on the message that was first, so
  // reading goes on from there, or back on the button after a failure, unless the user has moved on.
  useEffect(() => {
    if (isLoadingEarlier || !firstBefore.current) return;
    const item = itemOf(firstBefore.current);
    firstBefore.current = null;
    const focused = document.activeElement;
    if (focused && focused !== document.body && focused !== earlierRef.current) return;
    const target = loadEarlierFailed ? earlierRef.current : item;
    if (!(target instanceof HTMLElement)) return;
    if (target === item) target.tabIndex = -1;
    target.focus({ preventScroll: true });
    // Only when loading ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoadingEarlier]);

  return (
    <div ref={rootRef} className="flex flex-col gap-md">
      {hasEarlier && (
        <div className="flex flex-col items-center gap-sm text-center">
          {loadEarlierFailed && (
            <p role="alert" className="text-sm">
              Could not load earlier messages. Check your connection and try again.
            </p>
          )}
          <Button
            ref={earlierRef}
            variant="secondary"
            loading={isLoadingEarlier}
            onClick={() => {
              firstBefore.current = messages[0]?.id ?? null;
              loadEarlier();
            }}
          >
            {loadEarlierFailed ? "Try again" : "Load earlier"}
          </Button>
        </div>
      )}
      <ol ref={listRef} aria-label="Messages" className="flex flex-col gap-md">
        {messages.map((message) => (
          <MessageItem key={message.id} message={message} />
        ))}
      </ol>
    </div>
  );
}
