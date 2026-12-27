/**
 * Validated runtime config. Only `NEXT_PUBLIC_API_URL` is read, and only through this module.
 */

/**
 * Validate and normalise the API base URL (must include the `/api/v1` prefix, e.g.
 * `http://127.0.0.1:8000/api/v1`). Throws with an actionable message instead of
 * letting a request fail later with an obscure error.
 */
export function readApiUrl(raw: string | undefined): string {
  const value = raw?.trim();
  if (!value) {
    throw new Error(
      "NEXT_PUBLIC_API_URL is not set. Add it to .env.local, e.g. NEXT_PUBLIC_API_URL=http://127.0.0.1:8000/api/v1",
    );
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`NEXT_PUBLIC_API_URL must be an absolute http(s) URL, got "${value}".`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`NEXT_PUBLIC_API_URL must use http or https, got "${value}".`);
  }
  return value.replace(/\/+$/, "");
}

/**
 * Reads the env var at call time. The literal `process.env.NEXT_PUBLIC_API_URL` is what
 * Next.js inlines at build time, so keep it spelled out here.
 */
export function getApiUrl(): string {
  return readApiUrl(process.env.NEXT_PUBLIC_API_URL);
}
