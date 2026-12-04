/**
 * Presentational pieces shared by the doubt page, its loading state and the
 * chat island. No directive: safe in both environments.
 */
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/PageHeader";
import { cn } from "@/lib/utils";

export const DOUBT_FRAME = "flex h-svh min-h-0 flex-col";

const SKELETON_TURNS = [
  { role: "learner", lines: ["w-40"] },
  { role: "tutor", lines: ["w-full", "w-11/12", "w-2/3"] },
  { role: "learner", lines: ["w-52"] },
  { role: "tutor", lines: ["w-full", "w-3/4"] },
] as const;

export function DoubtSkeleton() {
  return (
    <div className={DOUBT_FRAME}>
      <PageHeader breadcrumbs={[{ label: "Doubts" }]} />
      <div
        className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6 sm:px-6"
        role="status"
        aria-label="Loading doubts"
      >
        {SKELETON_TURNS.map((turn, i) =>
          turn.role === "learner" ? (
            <div key={i} className="flex justify-end">
              <div className="flex max-w-[85%] flex-col gap-2 rounded-xl rounded-tr-sm bg-surface-2 px-3 py-2.5">
                {turn.lines.map((w, j) => (
                  <Skeleton key={j} className={cn("h-3", w)} />
                ))}
              </div>
            </div>
          ) : (
            <div key={i} className="flex gap-3">
              <Skeleton className="size-6 shrink-0 rounded-md" />
              <div className="flex flex-1 flex-col gap-2 pt-1">
                {turn.lines.map((w, j) => (
                  <Skeleton key={j} className={cn("h-3", w)} />
                ))}
              </div>
            </div>
          ),
        )}
      </div>
    </div>
  );
}
