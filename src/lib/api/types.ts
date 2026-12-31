/**
 * DTOs hand-written from docs/API.md (D5). Field names stay snake_case, exactly as the API sends them.
 * Fields docs/API.md leaves open are marked `unknown` or nullable and listed in docs/FRONTEND_PLAN.md.
 */

export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  page_size: number;
};

export type PageParams = { page?: number; page_size?: number };

// ---- Auth ----
export type User = {
  id: string;
  email: string;
  full_name: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type SignupRequest = { email: string; password: string; full_name?: string };

export type TokenResponse = { access_token: string; token_type: "bearer" };

// ---- Sessions and messages ----
export type SessionStatus = "draft" | "active" | "completed" | "archived";

export type Session = {
  id: string;
  user_id: string;
  title: string;
  status: SessionStatus;
  summary: string | null;
  created_at: string;
  updated_at: string;
};

export type CreateSessionRequest = { title?: string };

export type MessageRole = "user" | "assistant" | "system";

export type Message = {
  id: string;
  session_id: string;
  role: MessageRole;
  content: string;
  created_at: string;
};

export type CreateMessageRequest = { role: MessageRole; content: string };

// ---- Free chat ----
export type TokenUsage = { prompt_tokens: number; completion_tokens: number; total_tokens: number };

export type ChatRequest = { content: string };

export type ChatResponse = { message: Message; usage: TokenUsage };

/** Events from `POST /sessions/{id}/chat/stream`. An `error` event arrives with HTTP 200. */
export type ChatStreamEvent =
  | { type: "token"; content: string }
  | { type: "done"; message_id: string }
  | { type: "error"; detail: string };

// ---- Structured interview ----
export type InterviewRequest = { resume_text?: string; answer?: string; max_questions?: number };

/** `data` keys depend on the node. Treat unknown stages and keys as optional (docs/API.md). */
export type InterviewStageEvent = { type: "stage"; stage: string; data: Record<string, unknown> };

/** Where an interview stands. Which fields are set depends on the state (docs/API.md). */
export type InterviewResult = {
  is_complete: boolean;
  current_question?: string;
  question_number?: number;
  max_questions?: number;
  previous_feedback?: string;
  previous_score?: number;
  final_report?: string;
  average_score?: number;
};

export type InterviewDoneEvent = { type: "done" } & InterviewResult;

export type InterviewStatus = "not_started" | "waiting_for_answer" | "interrupted" | "completed";

/** `GET /sessions/{id}/interview` */
export type InterviewState = { status: InterviewStatus } & InterviewResult;

export type InterviewStreamEvent =
  | InterviewStageEvent
  | InterviewDoneEvent
  | { type: "error"; detail: string };

// ---- Documents ----
export type DocumentType = "resume" | "job_description";

export type DocumentStatus =
  | "uploading"
  | "uploaded"
  | "extracting"
  | "processed"
  | "embedding"
  | "indexed"
  | "failed";

export type Document = {
  id: string;
  user_id: string;
  session_id: string | null;
  document_type: DocumentType;
  original_filename: string;
  mime_type: string;
  file_size: number;
  status: DocumentStatus;
  page_count: number | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
};

/** `GET /documents/{id}`: the document plus its extracted text. Nullability is assumed; see FRONTEND_PLAN. */
export type DocumentDetail = Document & { extracted_text: string | null };

export type UploadDocumentParams = {
  document_type: DocumentType;
  session_id?: string;
};

export type ListDocumentsParams = PageParams & {
  session_id?: string;
  document_type?: DocumentType;
};

// ---- Jobs ----
export type JobType = "embed_document";

export type JobStatus = "pending" | "running" | "completed" | "failed" | "dead";

export type Job = {
  id: string;
  user_id: string;
  job_type: JobType;
  status: JobStatus;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error: string | null;
  progress: number;
  progress_message: string | null;
  attempts: number;
  max_attempts: number;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
};

export type ListJobsParams = PageParams & { job_type?: JobType; status?: JobStatus };

// ---- Health (served at the origin, not under /api/v1) ----
export type HealthResponse = { status: string } & Record<string, unknown>;
