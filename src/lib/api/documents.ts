import type { ApiClient } from "./client";
import type {
  Document,
  DocumentDetail,
  Job,
  ListDocumentsParams,
  Page,
  UploadDocumentParams,
} from "./types";

/**
 * POST /documents/upload (multipart, field `file`). Resume = PDF only; job description = PDF or .txt.
 * 409 means the file was already uploaded.
 */
export function uploadDocument(
  client: ApiClient,
  file: Blob,
  filename: string,
  params: UploadDocumentParams,
): Promise<Document> {
  const formData = new FormData();
  formData.append("file", file, filename);
  return client.request<Document>({
    method: "POST",
    path: "/documents/upload",
    query: { document_type: params.document_type, session_id: params.session_id },
    formData,
  });
}

/** GET /documents/ */
export function listDocuments(client: ApiClient, params: ListDocumentsParams = {}): Promise<Page<Document>> {
  return client.request<Page<Document>>({ path: "/documents/", query: { ...params } });
}

/** GET /documents/{id}: includes extracted_text. */
export function getDocument(client: ApiClient, documentId: string): Promise<DocumentDetail> {
  return client.request<DocumentDetail>({ path: `/documents/${encodeURIComponent(documentId)}` });
}

/** DELETE /documents/{id}. Soft delete. */
export function deleteDocument(client: ApiClient, documentId: string): Promise<Document> {
  return client.request<Document>({ method: "DELETE", path: `/documents/${encodeURIComponent(documentId)}` });
}

/** POST /documents/{id}/embed. Returns 202 with a Job to poll. */
export function embedDocument(client: ApiClient, documentId: string): Promise<Job> {
  return client.request<Job>({ method: "POST", path: `/documents/${encodeURIComponent(documentId)}/embed` });
}
