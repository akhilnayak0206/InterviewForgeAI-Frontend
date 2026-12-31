"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import type { Session } from "@/lib/api/types";
import { SessionMeta, sessionTitle } from "./session";
import { useDeleteSession, useIsDeletingSession } from "./useDeleteSession";
import { useSessions } from "./useSessions";

export function SessionList({ emptyAction }: { emptyAction: ReactNode }) {
  const { sessions, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError } =
    useSessions();
  const isDeleting = useIsDeletingSession();
  const listRef = useRef<HTMLUListElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const shownBefore = useRef<number | null>(null);

  // The button is disabled while loading, which drops keyboard focus. Put it on the first new session,
  // back on the button, or on the last session if both are gone, unless the user has moved on.
  useEffect(() => {
    if (isFetchingNextPage || shownBefore.current === null) return;
    const list = listRef.current;
    const firstNew = list?.children[shownBefore.current]?.querySelector("a");
    shownBefore.current = null;
    const focused = document.activeElement;
    if (focused && focused !== document.body && focused !== moreRef.current) return;
    (firstNew ?? moreRef.current ?? list?.lastElementChild?.querySelector("a"))?.focus({ preventScroll: true });
  }, [isFetchingNextPage]);

  if (!sessions) {
    if (!error) {
      return (
        <div className="flex justify-center py-xl text-muted">
          <Spinner label="Loading sessions" />
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center gap-md py-xl text-center">
        <LoadError message="Could not load your sessions." error={error} />
        <Button onClick={() => refetch()}>Try again</Button>
      </div>
    );
  }

  if (sessions.length === 0) {
    return (
      <EmptyState title="No interview sessions yet" description="Create one for each role you are preparing for.">
        <div className="mt-md">{emptyAction}</div>
      </EmptyState>
    );
  }

  const loadMore = () => {
    shownBefore.current = sessions.length;
    void fetchNextPage();
  };

  return (
    <div className="flex flex-col gap-lg">
      <ul ref={listRef} aria-label="Sessions" className="flex flex-col gap-sm">
        {sessions.map((session) => (
          <SessionRow key={session.id} session={session} />
        ))}
      </ul>
      {hasNextPage && (
        <div className="flex flex-col items-center gap-md text-center">
          {isFetchNextPageError && error && <LoadError message="Could not load more sessions." error={error} />}
          <Button
            ref={moreRef}
            variant="secondary"
            loading={isFetchingNextPage}
            disabled={isDeleting}
            onClick={loadMore}
          >
            {isFetchNextPageError ? "Try again" : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}

function SessionRow({ session }: { session: Session }) {
  const rowRef = useRef<HTMLLIElement>(null);
  const { confirm, dialog } = useConfirm();
  const { mutate, isPending } = useDeleteSession({ beforeRemove: () => rowRef.current && moveFocusOut(rowRef.current) });
  const title = sessionTitle(session);

  async function askToDelete() {
    if (isPending) return;
    const confirmed = await confirm({
      title: `Delete “${title}”?`,
      description: "Its messages are deleted too. This cannot be undone.",
      confirmLabel: "Delete session",
      danger: true,
    });
    if (confirmed) mutate(session.id);
  }

  return (
    <li ref={rowRef} className="flex items-center rounded-card border border-border bg-surface">
      <Link
        href={`/sessions/${session.id}`}
        className="flex min-w-0 flex-1 flex-col gap-xs rounded-card px-md py-md hover:bg-background"
      >
        <span className="line-clamp-2 font-medium wrap-anywhere">{title}</span>
        <SessionMeta session={session} />
      </Link>
      {/* aria-disabled, not disabled: a disabled button would drop the keyboard focus. */}
      <Button
        variant="ghost"
        aria-label={`Delete ${title}`}
        aria-disabled={isPending}
        onClick={askToDelete}
        className="mx-sm size-11 shrink-0 justify-center"
      >
        {isPending ? <Spinner label={null} /> : <TrashIcon />}
      </Button>
      {dialog}
    </li>
  );
}

/** Moves the focus from a row that is about to go to the next row, the previous one, or the page heading. */
function moveFocusOut(row: HTMLElement) {
  const focused = document.activeElement;
  if (focused && focused !== document.body && !row.contains(focused)) return;
  const neighbour = row.nextElementSibling ?? row.previousElementSibling;
  const target = neighbour?.querySelector("button") ?? document.querySelector("h1");
  if (target?.tagName === "H1") target.tabIndex = -1;
  target?.focus({ preventScroll: true });
}

function TrashIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5 text-muted"
    >
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
    </svg>
  );
}

function LoadError({ message, error }: { message: string; error: Error }) {
  return (
    <div role="alert">
      <p className="font-medium">{message}</p>
      <p className="text-sm text-muted">{error.message}</p>
    </div>
  );
}
