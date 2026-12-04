/**
 * Tiny client-side fetch helper. Same-origin requests send the session cookie
 * automatically. Throws an ApiClientError (with a message safe to show the
 * learner) on non-2xx or network failure, with a `status` property so callers
 * can special-case 401. `status` is 0 when the request never reached the server.
 *
 * Only a JSON `{ error }` body from our own routes is trusted as the message.
 * Anything else (Vercel's plain-text FUNCTION_INVOCATION_TIMEOUT page, a proxy's
 * HTML) is replaced by a friendly message for its status code.
 */
export class ApiClientError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Worth trying again later: offline, a timeout, rate limiting, or a server-side failure. */
export function isTransientError(error: unknown): boolean {
  if (!(error instanceof ApiClientError)) return true;
  const { status } = error;
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

export const OFFLINE = "Couldn't reach LearnPath. Check your connection and try again.";

export function messageForStatus(status: number): string {
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (status === 403) return "You don't have access to this.";
  if (status === 404) return "We couldn't find what you were looking for.";
  if (status === 408 || status === 504)
    return "This is taking longer than expected. Please try again.";
  if (status === 413) return "That's too large to send.";
  if (status === 429) return "Too many requests. Please wait a moment and try again.";
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return `Request failed (${status}).`;
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function serverMessage(data: unknown): string | undefined {
  const error = (data as { error?: unknown } | null)?.error;
  return typeof error === "string" && error.trim() ? error : undefined;
}

export async function api<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  let text: string;
  try {
    res = await fetch(path, {
      method: options.method ?? (options.body ? "POST" : "GET"),
      headers: options.body ? { "content-type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    text = await res.text();
  } catch {
    throw new ApiClientError(0, OFFLINE);
  }

  const data = text ? parseJson(text) : null;

  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      serverMessage(data) ?? messageForStatus(res.status),
      (data as { details?: unknown } | null)?.details,
    );
  }
  if (text && data === null) {
    throw new ApiClientError(res.status, messageForStatus(500));
  }
  return data as T;
}
