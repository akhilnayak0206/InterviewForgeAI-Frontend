import type { ApiClient } from "./client";
import type { Job, ListJobsParams, Page } from "./types";

/** GET /jobs/ (own jobs only) */
export function listJobs(client: ApiClient, params: ListJobsParams = {}): Promise<Page<Job>> {
  return client.request<Page<Job>>({ path: "/jobs/", query: { ...params } });
}

/** GET /jobs/{id}. Poll every 1–2 s; stop on completed or dead. */
export function getJob(client: ApiClient, jobId: string): Promise<Job> {
  return client.request<Job>({ path: `/jobs/${encodeURIComponent(jobId)}` });
}
