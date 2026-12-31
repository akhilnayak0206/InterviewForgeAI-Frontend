import { useInfiniteQuery } from "@tanstack/react-query";
import { getApiClient } from "@/lib/api";
import { listSessions } from "@/lib/api/sessions";
import { sessionKeys } from "./session";

const PAGE_SIZE = 20;

/** All loaded sessions, newest first (the backend sorts them). */
export function useSessions() {
  const { data, ...query } = useInfiniteQuery({
    queryKey: sessionKeys.list(),
    queryFn: ({ pageParam }) => listSessions(getApiClient(), { page: pageParam, page_size: PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: ({ page, page_size, total }) => (page * page_size < total ? page + 1 : undefined),
  });

  // Pages shift when a session is added or deleted, so the same one can come back on the next page.
  const byId = new Map(data?.pages.flatMap((page) => page.items).map((session) => [session.id, session]));
  return { ...query, sessions: data && [...byId.values()] };
}
