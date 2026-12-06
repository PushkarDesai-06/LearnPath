"use client";

import Link from "next/link";
import { ChevronDown, MessageCircleQuestionMark } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DoubtThreadDTO } from "@/lib/data/types";
import { cn } from "@/lib/utils";

export function threadHref(curriculumId: string, lessonRef: string | null): string {
  const params = new URLSearchParams({ id: curriculumId });
  if (lessonRef) params.set("lesson", lessonRef);
  return `/doubt?${params}`;
}

export const threadKey = (thread: Pick<DoubtThreadDTO, "lessonRef">) => thread.lessonRef ?? "general";

function threadDetail(thread: DoubtThreadDTO): string {
  const count = thread.doubtCount === 1 ? "1 doubt" : `${thread.doubtCount} doubts`;
  if (!thread.lessonRef) return thread.doubtCount ? `Whole topic · ${count}` : "Whole topic";
  return thread.doubtCount ? `${thread.moduleTitle} · ${count}` : (thread.moduleTitle ?? "");
}

/** Desktop: General first, then each lesson with doubts, newest first. */
export function ThreadRail({
  curriculumId,
  threads,
  selected,
}: {
  curriculumId: string;
  threads: DoubtThreadDTO[];
  selected: DoubtThreadDTO;
}) {
  return (
    <nav
      aria-label="Doubt threads"
      className="flex w-64 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border p-2 max-lg:hidden"
    >
      {threads.map((thread) => {
        const active = threadKey(thread) === threadKey(selected);
        return (
          <Link
            key={threadKey(thread)}
            href={threadHref(curriculumId, thread.lessonRef)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-col gap-0.5 rounded-md px-2.5 py-2 text-left transition-colors duration-(--dur-fast) hover:bg-hover active:bg-active",
              active && "bg-active",
            )}
          >
            <span className="truncate text-[13px] font-medium">{thread.title}</span>
            <span className="truncate text-xs text-muted-foreground">{threadDetail(thread)}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Phones: the same list as a picker above the conversation. */
export function ThreadPicker({
  curriculumId,
  threads,
  selected,
}: {
  curriculumId: string;
  threads: DoubtThreadDTO[];
  selected: DoubtThreadDTO;
}) {
  return (
    <div className="shrink-0 border-b border-border px-4 py-2 lg:hidden">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="max-w-full justify-start">
            <MessageCircleQuestionMark data-icon="inline-start" />
            <span className="truncate">{selected.title}</span>
            <ChevronDown data-icon="inline-end" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[min(20rem,calc(100vw-2rem))]">
          {threads.map((thread) => (
            <DropdownMenuItem key={threadKey(thread)} asChild>
              <Link
                href={threadHref(curriculumId, thread.lessonRef)}
                aria-current={threadKey(thread) === threadKey(selected) ? "page" : undefined}
                className="flex flex-col items-start gap-0.5"
              >
                <span className="w-full truncate font-medium">{thread.title}</span>
                <span className="w-full truncate text-xs text-muted-foreground">
                  {threadDetail(thread)}
                </span>
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
