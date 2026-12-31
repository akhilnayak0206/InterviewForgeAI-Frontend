import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { sessionKeys } from "@/features/sessions/session";
import { getApiClient } from "@/lib/api";
import { getInterview, interviewStreamTarget } from "@/lib/api/interview";
import type { InterviewState, InterviewStreamEvent } from "@/lib/api/types";
import { useSseStream } from "@/lib/useSseStream";
import { markSent } from "./drafts";
import { interviewKeys, requestFor, type Wanted } from "./interview";

/** Every step reports back when it is done. After this long without news, the connection is as good as lost. */
const SILENCE_LIMIT = 120_000;

/**
 * The interview of one session. `state` is always what the server last said, from GET or from the end of a turn.
 * `turn.run(wanted)` runs one turn; `turn.error` says why the last one stopped.
 */
export function useInterview(sessionId: string) {
  const queryClient = useQueryClient();
  const { status, events, start, abort } = useSseStream<InterviewStreamEvent>();
  const mutationKey = interviewKeys.turn(sessionId);
  const stateQuery = {
    queryKey: interviewKeys.state(sessionId),
    queryFn: () => getInterview(getApiClient(), sessionId),
    networkMode: "always", // offline must end in a message, not wait silently
    staleTime: 0,
  } as const;

  const turn = useMutation({
    mutationKey,
    networkMode: "always",
    mutationFn: async (wanted?: Wanted) => {
      const loadState = () => queryClient.fetchQuery({ ...stateQuery, retry: 1 });
      // Ask first: after a lost connection, or with a second window open, the server may be further than this page.
      const request = requestFor(await loadState(), wanted);
      if (!request) return;

      const result = await start(interviewStreamTarget(sessionId, request));
      const answer = wanted && "question" in wanted ? wanted : null;
      const last = result.events.at(-1);
      if (result.status === "done" && last?.type === "done") {
        if (answer) markSent(sessionId, answer.question);
        queryClient.setQueryData<InterviewState>(stateQuery.queryKey, {
          ...last,
          status: last.is_complete ? "completed" : "waiting_for_answer",
        });
        return;
      }
      const now = await loadState();
      const isStillOpen = answer !== null && requestFor(now, answer) !== null;
      // The server saves the answer before it reports the first step.
      const isSaved = !isStillOpen && (result.events.length > 0 || now.status === "interrupted");
      if (answer && isSaved) markSent(sessionId, answer.question);
      if (now.status === "not_started" || now.status === "interrupted" || isStillOpen) {
        throw result.error ?? new Error("The turn was stopped");
      }
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: sessionKeys.all }),
  });

  const query = useQuery({
    ...stateQuery,
    enabled: !turn.isPending, // the running turn brings the next state
    // The turn may still be running in another window. Look again, but never send anything unasked.
    refetchInterval: ({ state }) => (state.data?.status === "interrupted" ? 5_000 : false),
  });

  useEffect(() => {
    if (status !== "streaming") return;
    const timer = setTimeout(abort, SILENCE_LIMIT);
    return () => clearTimeout(timer);
  }, [status, events.length, abort]);

  return {
    state: query.data,
    loadError: query.error,
    reload: query.refetch,
    events,
    turn: {
      isPending: turn.isPending,
      isSuccess: turn.isSuccess,
      error: turn.error,
      /** The question the last turn tried to answer, if it was about an answer. */
      question: turn.variables && "question" in turn.variables ? turn.variables.question : undefined,
      /** Ignored while a turn is running, also before the page has been redrawn. */
      run: (wanted?: Wanted) => {
        if (!queryClient.isMutating({ mutationKey })) turn.mutate(wanted);
      },
    },
  };
}
