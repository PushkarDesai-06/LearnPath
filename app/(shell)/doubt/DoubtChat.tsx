"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, MoreHorizontal, Trash2 } from "@/components/icons";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/client/api";
import { streamText } from "@/lib/client/stream";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Markdown } from "@/components/Markdown";
import {
  AssistantAvatar,
  AssistantTurn,
  ChatComposer,
  TypingBars,
  UserBubble,
} from "@/components/chat/ChatParts";
import { PageHeader } from "@/components/shell/PageHeader";
import type { DoubtThreadDTO, TutorMessageDTO } from "@/lib/data/types";
import { DOUBT_FRAME } from "./DoubtParts";
import { ThreadPicker, ThreadRail, threadHref } from "./DoubtThreads";

interface Turn {
  id: string;
  role: "learner" | "tutor";
  text: string;
  streaming?: boolean;
}

let nextId = 0;
const newId = () => `d${(nextId++).toString(36)}`;

/** General doubts go to the topic thread; a lesson's go through its tutor, in doubt mode. */
function askRequest(
  curriculumId: string,
  lessonRef: string | null,
  message: string,
) {
  return lessonRef
    ? {
        path: `/api/lesson/${encodeURIComponent(lessonRef)}/tutor`,
        body: { type: "doubt", mode: "doubt", blockIndex: null, message },
      }
    : { path: "/api/doubt", body: { message, curriculumId } };
}

/**
 * The doubt threads of one topic: General, plus one per lesson. Each is its own
 * conversation, separate from the lesson's walkthrough. Replies stream in as
 * they're written. Remount per thread (key it) so a switch starts clean.
 */
export function DoubtChat({
  curriculumId,
  topicTitle,
  threads,
  selected,
  initialMessages,
}: {
  curriculumId: string;
  topicTitle: string;
  threads: DoubtThreadDTO[];
  selected: DoubtThreadDTO;
  initialMessages: TutorMessageDTO[];
}) {
  const { lessonRef } = selected;
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>(() =>
    initialMessages.map((m) => ({ id: newId(), role: m.role, text: m.text })),
  );
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [turns]);

  async function send() {
    const message = draft.trim();
    if (!message || busy) return;
    const learnerId = newId();
    const tutorId = newId();
    setTurns((list) => [
      ...list,
      { id: learnerId, role: "learner", text: message },
      { id: tutorId, role: "tutor", text: "", streaming: true },
    ]);
    setDraft("");
    setBusy(true);
    try {
      const request = askRequest(curriculumId, lessonRef, message);
      const text = await streamText(request.path, request.body, (soFar) =>
        setTurns((list) =>
          list.map((t) => (t.id === tutorId ? { ...t, text: soFar } : t)),
        ),
      );
      setTurns((list) =>
        list.map((t) =>
          t.id === tutorId ? { ...t, text: text.trim(), streaming: false } : t,
        ),
      );
      router.refresh();
    } catch (error) {
      setTurns((list) =>
        list.filter((t) => t.id !== tutorId && t.id !== learnerId),
      );
      setDraft(message);
      if (error instanceof ApiClientError && error.status === 401) {
        router.push("/login");
        return;
      }
      toast.error(
        error instanceof Error ? error.message : "The tutor couldn't answer.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if (busy) return;
    setBusy(true);
    try {
      await api("/api/doubt", {
        method: "DELETE",
        body: { curriculumId, lessonRef },
      });
      setTurns([]);
      toast.success("Doubts cleared");
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't clear your doubts",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={DOUBT_FRAME}>
      <PageHeader
        breadcrumbs={[
          { label: topicTitle, href: `/dashboard?id=${curriculumId}` },
          { label: "Doubts", href: threadHref(curriculumId, null) },
          { label: selected.title },
        ]}
        actions={
          lessonRef && (
            <Button variant="secondary" size="sm" asChild>
              <Link href={`/learn/${encodeURIComponent(lessonRef)}?doubt=1`}>
                <BookOpen data-icon="inline-start" />
                Open lesson
              </Link>
            </Button>
          )
        }
        menu={
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Doubt options"
                  >
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>Doubt options</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem
                disabled={busy || turns.length === 0}
                onSelect={() => void clear()}
              >
                <Trash2 />
                Clear conversation
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      <ThreadPicker
        curriculumId={curriculumId}
        threads={threads}
        selected={selected}
      />
      <div className="flex min-h-0 flex-1">
        <ThreadRail
          curriculumId={curriculumId}
          threads={threads}
          selected={selected}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            <div ref={scrollRef} className="h-full overflow-y-auto">
              <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pt-6 pb-10 sm:px-6">
                {turns.length === 0 && (
                  <AssistantTurn>
                    {lessonRef ? (
                      <>
                        <p>Ask anything about {selected.title}.</p>
                        <p className="mt-1 text-[12px] text-muted-foreground">
                          I can see the whole lesson and what you covered before
                          it. This is separate from the lesson&apos;s
                          walkthrough.
                        </p>
                      </>
                    ) : (
                      <>
                        <p>Ask anything about {topicTitle}.</p>
                        <p className="mt-1 text-[12px] text-muted-foreground">
                          I answer from the lessons you&apos;ve opened. Doubts
                          about one lesson get their own thread when you ask
                          them inside it.
                        </p>
                      </>
                    )}
                  </AssistantTurn>
                )}
                {turns.map((turn) =>
                  turn.role === "learner" ? (
                    <UserBubble key={turn.id}>{turn.text}</UserBubble>
                  ) : turn.streaming && !turn.text ? (
                    <div key={turn.id} className="flex items-center gap-3">
                      <AssistantAvatar className="mt-0" />
                      <TypingBars label="Tutor is writing" />
                    </div>
                  ) : (
                    <AssistantTurn key={turn.id}>
                      <Markdown className="prose-p:my-2 prose-p:first:mt-0 prose-pre:my-2">
                        {turn.text}
                      </Markdown>
                    </AssistantTurn>
                  ),
                )}
              </div>
            </div>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-linear-to-t from-background to-transparent"
            />
          </div>

          <div className="shrink-0 px-4 pb-4 sm:px-6">
            <ChatComposer
              className="mx-auto w-full max-w-2xl"
              label={
                lessonRef
                  ? `Ask a doubt about ${selected.title}`
                  : "Ask a doubt"
              }
              placeholder="What's unclear?"
              value={draft}
              onChange={setDraft}
              onSubmit={() => void send()}
              busy={busy}
              disabled={busy}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
