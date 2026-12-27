import type { ApiClient, StreamTarget } from "./api/client";
import { ApiError } from "./api/errors";
import { fetchSse } from "./sse";

/** `aborted` is a user action, not a failure: `error` stays null. */
export type SseStatus = "idle" | "streaming" | "done" | "error" | "aborted";

export type SseState<T> = { status: SseStatus; events: readonly T[]; error: ApiError | null };

type StreamEvent = { type: string };

export type SseStream<T> = {
  getState(): SseState<T>;
  subscribe(listener: () => void): () => void;
  /** Starts a stream, replacing any running one. Resolves when it ends; never rejects. */
  start(target: StreamTarget): Promise<SseState<T>>;
  abort(): void;
};

export const IDLE_STATE: SseState<never> = { status: "idle", events: [], error: null };

/** State machine behind `useSseStream`, kept free of React so it can be unit tested. */
export function createSseStream<T extends StreamEvent>(getClient: () => ApiClient, onUnauthorized?: () => void): SseStream<T> {
  let state: SseState<T> = IDLE_STATE;
  let current: AbortController | undefined;
  const listeners = new Set<() => void>();

  function setState(next: SseState<T>) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  async function start(target: StreamTarget): Promise<SseState<T>> {
    current?.abort();
    const controller = new AbortController();
    current = controller;
    setState({ status: "streaming", events: [], error: null });

    // A replaced run must not touch the state of the run that replaced it.
    const isCurrent = () => current === controller && !controller.signal.aborted;
    const fail = (error: ApiError) => {
      if (error.status === 401) onUnauthorized?.();
      setState({ ...state, status: "error", error });
    };

    try {
      const client = getClient();
      const events = fetchSse<T>(client.buildUrl(target.path), {
        method: target.method === "GET" ? "GET" : "POST",
        body: target.json,
        token: client.getToken(),
        signal: controller.signal,
      });
      let finished = false;
      for await (const event of events) {
        if (!isCurrent()) return state;
        if (event.type === "error") {
          const detail = (event as { detail?: unknown }).detail;
          fail(
            new ApiError({
              status: 200,
              message: typeof detail === "string" && detail ? detail : "Something went wrong. Please try again.",
            }),
          );
          return state;
        }
        finished = event.type === "done";
        setState({ ...state, events: [...state.events, event] });
      }
      if (!isCurrent()) return state;
      if (finished) setState({ ...state, status: "done" });
      else fail(new ApiError({ status: 0, message: "The connection was lost before the reply finished." }));
    } catch (error) {
      if (!isCurrent()) return state;
      fail(error instanceof ApiError ? error : new ApiError({ status: 0, message: "Something went wrong. Please try again." }));
    }
    return state;
  }

  function abort() {
    if (state.status !== "streaming") return;
    current?.abort();
    setState({ ...state, status: "aborted" });
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start,
    abort,
  };
}
