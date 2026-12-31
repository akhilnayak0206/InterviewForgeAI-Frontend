"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { Loading, LoadError } from "@/components/ui/load-state";
import { MessageList } from "./MessageList";
import { useMessages } from "./useMessages";

export function HistorySection({ sessionId }: { sessionId: string }) {
  const { messages, error, refetch, ...earlier } = useMessages(sessionId);
  return (
    <section aria-labelledby="history-heading" className="flex flex-col gap-md">
      <h2 id="history-heading" className="text-lg font-semibold">
        History
      </h2>
      {messages ? (
        messages.length === 0 && !earlier.hasEarlier ? (
          <EmptyState
            title="No messages yet"
            description="The interviewer's questions and your answers will appear here, so you can read them again later."
          />
        ) : (
          <MessageList messages={messages} {...earlier} />
        )
      ) : error ? (
        <LoadError title="Could not load your messages." onRetry={() => void refetch()} />
      ) : (
        <Loading label="Loading messages" />
      )}
    </section>
  );
}
