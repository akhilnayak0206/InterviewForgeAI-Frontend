import type { ApiClient } from "./client";
import type { HealthResponse } from "./types";

/** GET /health (db + redis status; 503 when the DB is down). Served at the origin, not under /api/v1. */
export function getHealth(client: ApiClient): Promise<HealthResponse> {
  return client.request<HealthResponse>({ path: "/health", root: true, auth: false });
}

/** GET / (hello). Also at the origin. */
export function getRoot(client: ApiClient): Promise<Record<string, unknown>> {
  return client.request<Record<string, unknown>>({ path: "/", root: true, auth: false });
}
