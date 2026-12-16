/** Field name -> messages, from a 422 `detail[]` response. `_form` holds errors with no field. */
export type FieldErrors = Record<string, string[]>;

/** Every failed API call (HTTP error, network failure, or SSE `error` event) becomes this. */
export class ApiError extends Error {
  /** HTTP status, or 0 when the server could not be reached. */
  readonly status: number;
  readonly fieldErrors?: FieldErrors;

  constructor(init: { status: number; message: string; fieldErrors?: FieldErrors }) {
    super(init.message);
    this.name = "ApiError";
    this.status = init.status;
    this.fieldErrors = init.fieldErrors;
  }
}

/** One item of FastAPI's 422 `detail` array. */
export type ValidationErrorItem = {
  loc: Array<string | number>;
  msg: string;
  type: string;
};

/** Pure mapping from an error payload to ApiError. */
export function apiErrorFromPayload(status: number, payload: unknown): ApiError {
  if (payload && typeof payload === "object" && "detail" in payload) {
    const detail = (payload as { detail: unknown }).detail;

    if (typeof detail === "string" && detail.trim()) {
      return new ApiError({ status, message: detail });
    }

    if (Array.isArray(detail) && detail.length > 0) {
      const items = detail as ValidationErrorItem[];
      const fieldErrors: FieldErrors = {};
      for (const item of items) {
        const key = fieldKey(item.loc);
        (fieldErrors[key] ??= []).push(item.msg);
      }
      return new ApiError({
        status,
        message: items[0]?.msg ?? `Request failed (${status})`,
        fieldErrors,
      });
    }
  }
  return new ApiError({ status, message: `Request failed (${status})` });
}

/** `["body", "full_name"]` -> `"full_name"`; `["body", "items", 0]` -> `"items.0"`. */
function fieldKey(loc: Array<string | number>): string {
  const parts = loc.filter((segment, i) => !(i === 0 && (segment === "body" || segment === "query")));
  return parts.length > 0 ? parts.join(".") : "_form";
}

/** Reads a failed Response into an ApiError. A non-JSON body falls back to the status only. */
export async function apiErrorFromResponse(res: Response): Promise<ApiError> {
  let payload: unknown = undefined;
  try {
    payload = await res.json();
  } catch {
    payload = undefined;
  }
  return apiErrorFromPayload(res.status, payload);
}
