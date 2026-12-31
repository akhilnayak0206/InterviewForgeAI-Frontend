import { useInfiniteQuery } from "@tanstack/react-query";
import { getApiClient } from "@/lib/api";
import { listMessages } from "@/lib/api/messages";

const PAGE_SIZE = 50;

/** Query keys. Everything about messages starts with "messages", so one invalidation covers all of it. */
export const messageKeys = {
  all: ["messages"] as const,
  list: (sessionId: string) => [...messageKeys.all, "list", sessionId] as const,
};

/** The latest messages of a session, oldest first. `loadEarlier` adds the page before them. */
export function useMessages(sessionId: string) {
  const { data, isFetching, refetch, fetchNextPage, ...query } = useInfiniteQuery({
    queryKey: messageKeys.list(sessionId),
    queryFn: ({ pageParam }) =>
      listMessages(getApiClient(), sessionId, { page: pageParam, page_size: PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: ({ page, page_size, total }) => (page * page_size < total ? page + 1 : undefined),
    staleTime: 0, // An interview or chat, also in another browser tab, adds messages: ask again on every visit.
    networkMode: "always", // offline: fail now and offer a retry, instead of waiting silently
  });

  // By id, because new messages push older ones to the next page. Newest first in the API, so turned around here.
  const byId = new Map(data?.pages.flatMap((page) => page.items).map((message) => [message.id, message]));
  return {
    error: query.error,
    refetch,
    hasEarlier: query.hasNextPage,
    isLoadingEarlier: query.isFetchingNextPage,
    loadEarlierFailed: query.isFetchNextPageError,
    loadEarlier: async () => {
      // Loading the next page would cancel a refresh that is still running, and with it the newest messages.
      if (isFetching) await refetch({ cancelRefetch: false });
      await fetchNextPage();
    },
    // "system" is an instruction to the AI, not something that was said.
    messages: data && [...byId.values()].filter(({ role }) => role !== "system").reverse(),
  };
}
