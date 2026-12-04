/**
 * One step of the lesson tutor, streamed back as plain text. The browser owns
 * the walkthrough's pace and sends the event for each step; see
 * lib/server/lessonTutor.ts for what each event does and what the tutor sees.
 */
import { z } from "zod";
import { requireUser } from "@/lib/auth/guards";
import { handler, readJson } from "@/lib/http";
import { TUTOR_MESSAGE_MAX_CHARS } from "@/lib/domain/tutor";
import { lessonTutorTurn } from "@/lib/server/lessonTutor";

const blockIndex = z.number().int().min(0).max(500);
const text = z.string().trim().min(1).max(TUTOR_MESSAGE_MAX_CHARS);

const Event = z.discriminatedUnion("type", [
  z.object({ type: z.literal("step"), blockIndex }),
  z.object({
    type: z.literal("practice_result"),
    blockIndex,
    answer: text,
    correct: z.boolean(),
    attempt: z.number().int().min(1).max(50),
  }),
  z.object({
    type: z.literal("doubt"),
    mode: z.enum(["walkthrough", "doubt"]),
    blockIndex: blockIndex.nullable(),
    message: text,
  }),
  z.object({ type: z.literal("finish") }),
]);

export const POST = handler(
  async (request, ctx: { params: Promise<{ lessonId: string }> }) => {
    const { lessonId } = await ctx.params;
    const user = await requireUser();
    const event = await readJson(request, Event);
    return lessonTutorTurn(user._id, lessonId, event);
  },
);
