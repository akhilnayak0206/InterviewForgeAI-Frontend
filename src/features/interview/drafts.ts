import { useSyncExternalStore } from "react";

/** What the user wrote for one question. */
export type Draft = {
  sessionId: string;
  question: number;
  /** The question itself, to show next to the text when the server no longer returns it. */
  asked: string;
  text: string;
  /** The server has it, so it can no longer get lost. */
  sent?: boolean;
};

// Outside the page, because Next.js keeps only a few pages alive: this survives every move inside the app, also
// logging in again. Only in memory, so closing or reloading the browser page asks first.
let drafts: readonly Draft[] = [];
const NONE: readonly Draft[] = [];
const listeners = new Set<() => void>();

const askFirst = (event: BeforeUnloadEvent) => event.preventDefault();

function set(next: readonly Draft[]) {
  drafts = next;
  if (drafts.some(isUnsent)) window.addEventListener("beforeunload", askFirst);
  else window.removeEventListener("beforeunload", askFirst);
  listeners.forEach((listener) => listener());
}

export const isUnsent = (draft: Draft) => !draft.sent && draft.text.trim() !== "";

/** Replaces the draft of the same question. An empty text removes it. */
export function saveDraft(draft: Draft) {
  const others = drafts.filter((d) => d.sessionId !== draft.sessionId || d.question !== draft.question);
  set(draft.text ? [...others, draft] : others);
}

export function markSent(sessionId: string, question: number) {
  set(drafts.map((d) => (d.sessionId === sessionId && d.question === question ? { ...d, sent: true } : d)));
}

export function removeDrafts(sessionId: string) {
  set(drafts.filter((d) => d.sessionId !== sessionId));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The drafts of one session, the last changed one at the end. */
export function useDrafts(sessionId: string): Draft[] {
  return useSyncExternalStore(
    subscribe,
    () => drafts,
    () => NONE,
  ).filter((draft) => draft.sessionId === sessionId);
}
