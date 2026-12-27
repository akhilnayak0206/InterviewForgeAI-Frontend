"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getApiClient, notifyUnauthorized } from "./api";
import { createSseStream, IDLE_STATE, type SseState, type SseStream } from "./sseStream";

/**
 * Streams one SSE endpoint at a time.
 *
 *   const { status, events, error, start, abort } = useSseStream<ChatStreamEvent>();
 *   start(chatStreamTarget(sessionId, text));
 *
 * Starting again replaces the running stream. Unmounting aborts it. Events received before an error or an
 * abort are kept, so partial text stays on screen.
 */
export function useSseStream<T extends { type: string }>(): SseState<T> & Pick<SseStream<T>, "start" | "abort"> {
  const [stream] = useState(() => createSseStream<T>(getApiClient, notifyUnauthorized));
  const state = useSyncExternalStore(stream.subscribe, stream.getState, () => IDLE_STATE as SseState<T>);
  useEffect(() => () => stream.abort(), [stream]);
  return { ...state, start: stream.start, abort: stream.abort };
}
