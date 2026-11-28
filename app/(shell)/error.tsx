"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/errors/ErrorState";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";

/** Keeps the sidebar on screen when a signed in page fails to render. */
export default function ShellError({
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
      <PageHeader breadcrumbs={[{ label: "Error" }]} />
      <PageContainer>
        <ErrorState onRetry={retry} digest={error.digest} />
      </PageContainer>
    </>
  );
}
