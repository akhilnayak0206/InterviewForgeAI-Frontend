import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { getApiClient } from "@/lib/api";
import { getDocument, listDocuments, uploadDocument } from "@/lib/api/documents";
import type { Document, DocumentType, Job } from "@/lib/api/types";
import { documentKeys, mimeTypeOf } from "./document";
import { pollInterval, withPreparation, type SessionDocument } from "./preparation";
import { newestJobs, usePrepareDocument } from "./usePrepareDocument";

const PAGE_SIZE = 100; // the backend's maximum

/** Every document of the session, newest first. Reads all pages: there are few, and none may go missing silently. */
async function listAllDocuments(sessionId: string): Promise<Document[]> {
  // By id, because pages shift when a document is added in between.
  const found = new Map<string, Document>();
  for (let page = 1; ; page++) {
    const { items, total } = await listDocuments(getApiClient(), { session_id: sessionId, page, page_size: PAGE_SIZE });
    for (const document of items) found.set(document.id, document);
    if (items.length === 0 || page * PAGE_SIZE >= total) return [...found.values()];
  }
}

/** The documents of a session and how their preparation is going. Keeps looking while any is being prepared. */
export function useDocuments(sessionId: string) {
  const queryClient = useQueryClient();
  const queryKey = documentKeys.list(sessionId);
  return useQuery({
    queryKey,
    queryFn: async (): Promise<SessionDocument[]> => {
      // Jobs first: a job that ends in between then shows in the documents, instead of the other way round.
      const jobs = await newestJobs().catch((error) => {
        if (queryClient.getQueryData(queryKey)) throw error; // what is on the page is better than a guess
        return new Map<unknown, Job>(); // still list the documents
      });
      const documents = await listAllDocuments(sessionId);
      return documents.map((document) => withPreparation(document, jobs.get(document.id)));
    },
    refetchInterval: ({ state }) => pollInterval(state.data, state.dataUpdatedAt),
  });
}

export function useDocumentDetail(id: string) {
  return useQuery({
    queryKey: documentKeys.detail(id),
    queryFn: () => getDocument(getApiClient(), id),
    networkMode: "always", // offline: say so, instead of loading forever
  });
}

export type Upload = { file: File; type: DocumentType };

export function useUploadDocument(sessionId: string) {
  const queryClient = useQueryClient();
  const mutationKey = documentKeys.upload(sessionId);
  const prepare = usePrepareDocument(sessionId);
  const upload = useMutation({
    mutationKey,
    networkMode: "always", // offline: fail now and offer a retry, instead of waiting silently
    mutationFn: ({ file, type }: Upload) =>
      uploadDocument(getApiClient(), file.slice(0, file.size, mimeTypeOf(file.name) ?? file.type), file.name, {
        document_type: type,
        session_id: sessionId,
      }),
    onSuccess: (added) => {
      queryClient.setQueryData<SessionDocument[]>(
        documentKeys.list(sessionId),
        (documents) => documents && [withPreparation(added), ...documents],
      );
      if (added.status === "processed") prepare(added.id);
    },
    // After a failure too: the backend may have kept the file.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: documentKeys.list(sessionId) }),
  });
  // Read from the cache, so an upload is still known after leaving the page and coming back.
  const [uploading] = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: (mutation) => mutation.state.variables as Upload,
  });

  return {
    ...upload,
    uploading,
    /** Ignored while an upload is running, also before the page has been redrawn. */
    start: (next: Upload) => {
      if (!queryClient.isMutating({ mutationKey })) upload.mutate(next);
    },
  };
}
