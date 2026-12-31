import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/toast";
import { ApiError, getApiClient } from "@/lib/api";
import { deleteDocument } from "@/lib/api/documents";
import type { Document } from "@/lib/api/types";
import { documentKeys } from "./document";

/** Deletes a document and reports the result in a toast. `beforeRemove` runs while the row is still on the page. */
export function useDeleteDocument(sessionId: string, { beforeRemove }: { beforeRemove: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const listKey = documentKeys.list(sessionId);

  return useMutation({
    networkMode: "always", // Offline must fail now, not wait and delete later.
    mutationFn: async (id: string) => {
      try {
        await deleteDocument(getApiClient(), id);
      } catch (error) {
        // 404: already deleted, for example in another tab.
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
    },
    onSuccess: (_, id) => {
      beforeRemove();
      toast.success("Document deleted");
      queryClient.removeQueries({ queryKey: documentKeys.detail(id) });
      queryClient.setQueryData<Document[]>(listKey, (documents) => documents?.filter((document) => document.id !== id));
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
    onError: (error) => {
      const status = error instanceof ApiError ? error.status : undefined;
      if (status === 401) return; // The login page already explains what happened.
      toast.error(
        status === 0
          ? "Could not delete the document. Check your connection and try again."
          : "Could not delete the document. Something went wrong on the server. Try again.",
      );
    },
  });
}
