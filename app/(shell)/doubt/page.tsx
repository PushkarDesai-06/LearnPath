import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUserOrRedirect } from "@/lib/auth/current";
import { readDoubts } from "@/lib/data/tutor";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shell/PageHeader";
import { PageContainer } from "@/components/shell/PageContainer";
import { DoubtChat } from "./DoubtChat";
import { DoubtSkeleton } from "./DoubtParts";

async function DoubtContent({
  userId,
  topicId,
  lessonRef,
}: {
  userId: string;
  topicId: string | null;
  lessonRef: string | null;
}) {
  const doubts = await readDoubts(userId, topicId, lessonRef);
  if (doubts === null) notFound();
  if (doubts === undefined) {
    return (
      <>
        <PageHeader breadcrumbs={[{ label: "Doubts" }]} />
        <PageContainer width="reading">
          <div className="flex flex-col items-start gap-3 py-12">
            <p className="text-base font-medium">No topic yet</p>
            <p className="text-sm text-muted-foreground">
              Start a topic and open a lesson, then ask your doubts here.
            </p>
            <Button asChild>
              <Link href="/onboarding?new=1">Start a topic</Link>
            </Button>
          </div>
        </PageContainer>
      </>
    );
  }
  return (
    <DoubtChat
      key={`${doubts.curriculumId}:${doubts.selected.lessonRef ?? "general"}`}
      curriculumId={doubts.curriculumId}
      topicTitle={doubts.topicTitle}
      threads={doubts.threads}
      selected={doubts.selected}
      initialMessages={doubts.messages}
    />
  );
}

export default async function DoubtPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string | string[]; lesson?: string | string[] }>;
}) {
  const { id, lesson } = await searchParams;
  const topicId = typeof id === "string" ? id : null;
  const lessonRef = typeof lesson === "string" ? lesson : null;
  const user = await requireUserOrRedirect();

  // Keyed on the topic so a switch drops the old topic's thread at once.
  return (
    <Suspense key={topicId ?? ""} fallback={<DoubtSkeleton />}>
      <DoubtContent userId={user._id.toHexString()} topicId={topicId} lessonRef={lessonRef} />
    </Suspense>
  );
}
