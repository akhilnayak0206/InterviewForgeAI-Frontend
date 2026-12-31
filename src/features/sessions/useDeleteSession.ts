import { type InfiniteData, useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/toast";
import { removeDrafts } from "@/features/interview/drafts";
import { ApiError, getApiClient } from "@/lib/api";
import { deleteSession } from "@/lib/api/sessions";
import type { Page, Session } from "@/lib/api/types";
import { sessionKeys } from "./session";

const mutationKey = [...sessionKeys.all, "delete"];

/** Deletes a session and reports the result in a toast. `beforeRemove` runs while the row is still on the page. */
export function useDeleteSession({ beforeRemove }: { beforeRemove: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationKey,
    networkMode: "always", // Offline must fail now, not wait and delete later.
    mutationFn: async (id: string) => {
      try {
        await deleteSession(getApiClient(), id);
      } catch (error) {
        // 404: already deleted, for example in another tab.
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
    },
    onSuccess: (_, id) => {
      beforeRemove();
      toast.success("Session deleted");
      removeDrafts(id); // nothing left to warn about
      queryClient.removeQueries({ queryKey: sessionKeys.detail(id) });
      queryClient.setQueryData<InfiniteData<Page<Session>>>(
        sessionKeys.list(),
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({ ...page, items: page.items.filter((session) => session.id !== id) })),
          },
      );
      // Every later page has shifted by one, so load them all again.
      return queryClient.invalidateQueries({ queryKey: sessionKeys.list() });
    },
    onError: (error) => {
      // After a 401 the login page already explains what happened.
      if (error instanceof ApiError && error.status === 401) return;
      toast.error(`Could not delete the session. ${error.message}`);
    },
  });
}

/** True until the list is up to date again. Loading the next page before that would skip a session. */
export const useIsDeletingSession = () => useIsMutating({ mutationKey }) > 0;
