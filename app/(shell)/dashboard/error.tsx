"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/errors/ErrorState";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";

export default function DashboardError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Dashboard" }]} />
      <PageContainer>
        <ErrorState
          title="The dashboard could not load"
          description="Your progress is safe. This is usually temporary."
          onRetry={retry}
          digest={error.digest}
        />
      </PageContainer>
    </>
  );
}
