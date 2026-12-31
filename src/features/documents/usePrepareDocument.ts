import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { getApiClient } from "@/lib/api";
import { embedDocument } from "@/lib/api/documents";
import { listJobs } from "@/lib/api/jobs";
import type { Job } from "@/lib/api/types";
import { documentKeys } from "./document";
import { isActive, withPreparation, type Preparation, type SessionDocument } from "./preparation";

/** The newest job of each document, by document id. One page is enough: older jobs are finished or forgotten. */
export async function newestJobs(): Promise<Map<unknown, Job>> {
  const { items } = await listJobs(getApiClient(), { job_type: "embed_document", page_size: 100 });
  return new Map(items.reverse().map((job) => [job.payload.document_id, job])); // newest last, so it wins
}

/** Returns `start(documentId)`. Ignored while that document is already being started. */
export function usePrepareDocument(sessionId: string) {
  const queryClient = useQueryClient();
  const mutationKey = documentKeys.prepare(sessionId);
  const listKey = documentKeys.list(sessionId);
  const { mutate } = useMutation({
    mutationKey,
    networkMode: "always", // offline: fail now and offer a retry, instead of waiting silently
    mutationFn: async (id: string) => {
      // The backend accepts a second request while the first is waiting, and another tab may have sent one.
      const running = (await newestJobs()).get(id);
      return running && isActive(running) ? running : embedDocument(getApiClient(), id);
    },
    onSuccess: (job, id) =>
      queryClient.setQueryData<SessionDocument[]>(listKey, (documents) =>
        documents?.map((document) => (document.id === id ? withPreparation(document, job) : document)),
      ),
    // After a failure too: the request may have arrived, or the document may be gone.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: listKey }),
  });

  return (id: string) => {
    const starting = queryClient.isMutating({ mutationKey, predicate: ({ state }) => state.variables === id });
    if (!starting) mutate(id);
  };
}

/** How the preparation of a listed document is going, including a start that is on its way or did not arrive. */
export function usePreparation(sessionId: string, { id, preparation }: SessionDocument): Preparation | null {
  const lastStart = useMutationState({
    filters: { mutationKey: documentKeys.prepare(sessionId), predicate: ({ state }) => state.variables === id },
    select: ({ state }) => state.status,
  }).at(-1);
  if (lastStart === "pending") return "running";
  return lastStart === "error" && preparation === "none" ? "failed" : preparation;
}
