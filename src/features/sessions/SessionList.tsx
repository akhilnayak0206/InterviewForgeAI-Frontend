"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import type { Session } from "@/lib/api/types";
import { SessionMeta, sessionTitle } from "./session";
import { useSessions } from "./useSessions";

export function SessionList({ emptyAction }: { emptyAction: ReactNode }) {
  const { sessions, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError } =
    useSessions();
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
          <Button ref={moreRef} variant="secondary" loading={isFetchingNextPage} onClick={loadMore}>
            {isFetchNextPageError ? "Try again" : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}

function SessionRow({ session }: { session: Session }) {
  return (
    <li className="flex items-center rounded-card border border-border bg-surface">
      <Link
        href={`/sessions/${session.id}`}
        className="flex min-w-0 flex-1 flex-col gap-xs rounded-card px-md py-md hover:bg-background"
      >
        <span className="line-clamp-2 font-medium wrap-anywhere">{sessionTitle(session)}</span>
        <SessionMeta session={session} />
      </Link>
    </li>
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
