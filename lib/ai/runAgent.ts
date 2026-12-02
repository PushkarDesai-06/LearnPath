/**
 * Runs an Agents-SDK agent and returns its output, validated at runtime against
 * the given zod `schema`. Validation is OWNED here rather than delegated to the
 * SDK.
 *
 * The SDK does validate `result.finalOutput` against the agent's `outputType`
 * today — but only while its internal `isZodObject` guard recognizes our schema.
 * That guard reads zod's private `_zod.def` internals via a compat shim, so a
 * future `@openai/agents` or `zod` bump can break it; when it does,
 * `processFinalOutput` silently falls back to `JSON.parse` and returns
 * UNVALIDATED model JSON with no error (see the SDK's agent `processFinalOutput`).
 * Re-validating here with `safeParse` guarantees malformed AI output can never
 * flow into the routes regardless of SDK internals.
 *
 * On failure (a transient throw, or output that fails the schema — e.g. a lesson
 * block missing its content) we re-run once, appending the specific schema
 * violations so the model gets an actionable correction, before surfacing a 502.
 *
 * Every attempt shares one deadline. Vercel kills a function at its max
 * duration (300s on Hobby) and serves its own error page, so a stalled provider
 * must fail here first, as a JSON 504 the client can show.
 */
import type { Agent } from "@openai/agents";
import { z } from "zod";
import { getRunner } from "@/lib/ai/provider";
import { ApiError } from "@/lib/http";

const AGENT_DEADLINE_MS = 240_000;

const TIMED_OUT =
  "The AI is taking too long to respond right now. Please try again in a moment.";
const UNUSABLE_OUTPUT =
  "The AI couldn't produce a usable answer this time. Please try again.";

export async function runAgent<S extends z.ZodType>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  agent: Agent<any, any>,
  input: string,
  schema: S,
): Promise<z.infer<S>> {
  const runner = getRunner();
  const signal = AbortSignal.timeout(AGENT_DEADLINE_MS);
  let currentInput = input;
  let lastError = "";

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await runner.run(agent, currentInput, { signal });
      const parsed = schema.safeParse(result.finalOutput);
      if (parsed.success) return parsed.data;
      lastError = parsed.error.issues
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ");
    } catch (error) {
      if (signal.aborted) break;
      lastError = error instanceof Error ? error.message : String(error);
    }

    currentInput =
      input +
      `\n\nYour previous reply could not be used (${lastError}). ` +
      `Respond again with output that matches the required schema exactly.`;
  }

  if (signal.aborted) {
    console.error(`[ai] ${agent.name} timed out after ${AGENT_DEADLINE_MS}ms`);
    throw new ApiError(504, TIMED_OUT);
  }
  console.error(`[ai] ${agent.name} failed to produce valid output:`, lastError);
  throw new ApiError(502, UNUSABLE_OUTPUT);
}
