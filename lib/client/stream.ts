/**
 * POST JSON and read a plain-text streamed reply, handing the text so far to
 * `onChunk` as it arrives. Errors match `api()`: an ApiClientError with a
 * message that's safe to show. A stream that breaks part way (the server ends
 * it with an error when the model fails) throws too, so a cut-off reply is
 * never mistaken for a whole one.
 */
import {
  ApiClientError,
  messageForStatus,
  OFFLINE,
  parseJson,
  serverMessage,
} from "@/lib/client/api";

const BROKEN = "The tutor stopped before finishing. Please try again.";

export async function streamText(
  path: string,
  body: unknown,
  onChunk: (textSoFar: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiClientError(0, OFFLINE);
  }

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    const data = text ? parseJson(text) : null;
    throw new ApiClientError(res.status, serverMessage(data) ?? messageForStatus(res.status));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      onChunk(text);
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiClientError(502, BROKEN);
  }
  text += decoder.decode();
  if (!text.trim()) throw new ApiClientError(502, BROKEN);
  return text;
}
