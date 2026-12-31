import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { messageKeys } from "@/features/messages/useMessages";
import { chatStreamTarget } from "@/lib/api/chat";
import type { ChatStreamEvent, Message } from "@/lib/api/types";
import { useSseStream } from "@/lib/useSseStream";
import { conversation, type Turn } from "./chat";

const textOf = (events: readonly ChatStreamEvent[]) =>
  events.map((event) => (event.type === "token" ? event.content : "")).join("");

/** `saved` plus what is sent from this page. Leaving the page stops a running reply (see `useSseStream`). */
export function useChat(sessionId: string, saved: Message[]) {
  const queryClient = useQueryClient();
  const { events, start, abort } = useSseStream<ChatStreamEvent>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const running = useRef(false);

  /** Resolves when the reply has ended and is on the screen. Ignored while another one is running. */
  async function run(turn: Turn): Promise<Turn | undefined> {
    if (running.current) return;
    running.current = true;
    setTurns([...turns.filter(({ key }) => key !== turn.key), turn]);
    const { status, events, error } = await start(chatStreamTarget(sessionId, turn.text));
    const last = events.at(-1);
    const ended: Turn = {
      ...turn,
      status: status === "done" ? "done" : status === "aborted" ? "stopped" : "failed",
      reply: textOf(events),
      replyId: last?.type === "done" ? last.message_id : undefined,
      error,
    };
    running.current = false;
    flushSync(() => setTurns((all) => all.map((one) => (one.key === turn.key ? ended : one))));
    // Not in place of a request that is already running: that could be "Load earlier".
    void queryClient.invalidateQueries({ queryKey: messageKeys.list(sessionId) }, { cancelRefetch: false });
    return ended;
  }

  const isPending = turns.at(-1)?.status === "streaming";
  const shown = isPending ? turns.with(-1, { ...turns.at(-1)!, reply: textOf(events) }) : turns;
  return {
    rows: conversation(sessionId, saved, shown),
    isPending,
    stop: abort,
    send: (text: string) =>
      run({
        key: `sent-${turns.length}`,
        text,
        sentAt: new Date().toISOString(),
        status: "streaming",
        reply: "",
        attempts: 1,
        known: new Set(saved.map(({ id }) => id)),
      }),
    sendAgain: (turn: Turn) => run({ ...turn, status: "streaming", reply: "", error: null, attempts: turn.attempts + 1 }),
  };
}
