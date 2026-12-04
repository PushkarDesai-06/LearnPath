/**
 * Streams a text agent's reply as it is written. The tutor uses this instead of
 * `runAgent` because its replies are read as they arrive: a learner waiting on
 * a whole paragraph feels the latency, a learner watching it appear doesn't.
 *
 * There is no schema to check (the reply is prose). A provider failure before
 * the first word is retried once; see `streamTextResponse`.
 */
import type { Agent } from "@openai/agents";
import { getRunner } from "@/lib/ai/provider";
import { ApiError } from "@/lib/http";

const STREAM_DEADLINE_MS = 90_000;

/** `stop` ends the provider request early, for a reader that went away. */
export async function* streamAgentText(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  agent: Agent<any, any>,
  input: string,
  stop?: AbortSignal,
): AsyncGenerator<string> {
  const deadline = AbortSignal.timeout(STREAM_DEADLINE_MS);
  const signal = stop ? AbortSignal.any([deadline, stop]) : deadline;
  try {
    const result = await getRunner().run(agent, input, { stream: true, signal });
    for await (const event of result) {
      if (event.type === "raw_model_stream_event" && event.data.type === "output_text_delta") {
        if (event.data.delta) yield event.data.delta;
      }
    }
    await result.completed;
    if (result.error) throw result.error;
  } catch (error) {
    if (deadline.aborted) throw new TutorTimeout();
    throw error;
  }
  if (deadline.aborted) throw new TutorTimeout();
}

class TutorTimeout extends Error {
  constructor() {
    super(`The tutor's reply took longer than ${STREAM_DEADLINE_MS / 1000}s`);
  }
}

const UNAVAILABLE = "The tutor couldn't answer just now. Please try again.";

/**
 * Start a reply, retrying once if the provider fails or says nothing before the
 * first word. A timeout isn't retried: the learner has already waited the
 * whole deadline.
 */
type ReplySource = (stop: AbortSignal) => AsyncIterable<string>;

async function firstChunk(
  start: ReplySource,
  stop: AbortSignal,
): Promise<{ first: IteratorResult<string>; rest: AsyncIterator<string> }> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const rest = start(stop)[Symbol.asyncIterator]();
    try {
      const first = await rest.next();
      if (first.done) throw new Error("The tutor's reply was empty");
      return { first, rest };
    } catch (error) {
      lastError = error;
      if (error instanceof TutorTimeout) break;
    }
  }
  console.error("[tutor] reply failed before streaming:", lastError);
  throw new ApiError(502, UNAVAILABLE);
}

/**
 * A `text/plain` response that streams the reply and calls `onComplete` with
 * the whole of it once sent. It waits for the first chunk before answering, so
 * a provider that fails up front (retried once) becomes a JSON error the client
 * can show. A failure after that errors the body, so the client sees a broken
 * read rather than a reply cut short, and nothing is saved. If the reader
 * goes away, the provider request is stopped rather than left to run.
 */
export async function streamTextResponse(
  start: ReplySource,
  onComplete: (text: string) => Promise<void>,
): Promise<Response> {
  const stopper = new AbortController();
  const { first, rest } = await firstChunk(start, stopper.signal);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    cancel() {
      stopper.abort();
    },
    async start(controller) {
      let text = "";
      try {
        let step = first;
        while (!step.done) {
          text += step.value;
          controller.enqueue(encoder.encode(step.value));
          step = await rest.next();
        }
        if (!text.trim()) throw new Error("The tutor's reply was empty");
        await onComplete(text.trim());
        controller.close();
      } catch (error) {
        if (!stopper.signal.aborted) console.error("[tutor] reply failed:", error);
        stopper.abort();
        controller.error(error);
      }
    },
  });
  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

/** A fixed reply sent through the same channel, so the client reads every turn one way. */
export async function* fixedText(text: string): AsyncGenerator<string> {
  yield text;
}
