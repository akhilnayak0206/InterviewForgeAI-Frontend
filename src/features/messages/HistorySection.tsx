"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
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
