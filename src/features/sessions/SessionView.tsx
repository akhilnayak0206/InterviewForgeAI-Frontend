"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ApiError } from "@/lib/api";
import { SessionMeta, sessionTitle } from "./session";
import { SessionTabs } from "./SessionTabs";
import { useSession } from "./useSession";

const LAYOUT_TITLE = "Session · InterviewForge"; // same as in sessions/[id]/layout.tsx

/** Header and tabs of one session. `children` (the open tab) only render once the session has loaded. */
export function SessionView({ id, children }: { id: string; children: ReactNode }) {
  const { data: session, error, refetch } = useSession(id);
  const status = error instanceof ApiError ? error.status : undefined;
  const noAccess = status === 403;
  const notFound = status === 404 || status === 422; // 422: the id in the link is not a valid id

  const name = noAccess ? "No access" : notFound ? "Session not found" : session ? sessionTitle(session) : "Session";
  useEffect(() => {
    document.title = `${name} · InterviewForge`;
    // Opening a tab makes Next.js put the layout's title back, sometimes late.
    const observer = new MutationObserver(() => {
      if (document.title === LAYOUT_TITLE) document.title = `${name} · InterviewForge`;
    });
    observer.observe(document.head, { childList: true });
    return () => observer.disconnect();
  }, [name]);

  if (noAccess) {
    return (
      <Problem title="You don't have access to this session" description="It belongs to another account.">
        <ButtonLink href="/">Back to dashboard</ButtonLink>
      </Problem>
    );
  }
  if (notFound) {
    return (
      <Problem title="Session not found" description="It may have been deleted, or the link is wrong.">
        <ButtonLink href="/">Back to dashboard</ButtonLink>
      </Problem>
    );
  }
  // Checked before other errors: a failed background refresh must not replace a session that is already on screen.
  if (session) {
    return (
      <article className="flex flex-col gap-md">
        <Link href="/" className="self-start text-sm text-brand hover:underline">
          <span aria-hidden="true">← </span>Back to dashboard
        </Link>
        <header className="flex flex-col gap-xs">
          <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{sessionTitle(session)}</h1>
          <SessionMeta session={session} />
        </header>
        <SessionTabs id={id} />
        {children}
      </article>
    );
  }
  if (error) {
    return (
      <Problem
        title="We couldn't load this session"
        description="The server is not responding properly. Check your connection and try again."
      >
        <Button onClick={() => void refetch()}>Try again</Button>
        <ButtonLink href="/" variant="secondary">
          Back to dashboard
        </ButtonLink>
      </Problem>
    );
  }
  return <SessionLoading />;
}

export function SessionLoading() {
  return (
    <div className="flex justify-center py-xl text-muted">
      <Spinner label="Loading session" />
    </div>
  );
}

function Problem({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-sm py-xl text-center">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-muted">{description}</p>
      <div className="mt-md flex flex-wrap justify-center gap-sm">{children}</div>
    </div>
  );
}
