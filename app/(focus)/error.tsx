"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/errors/ErrorState";

/** Keeps the focus bar (and its Exit) on screen when onboarding or assessment fails. */
export default function FocusError({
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
    <ErrorState
      onRetry={retry}
      digest={error.digest}
      description="We couldn't load this step. Everything you've answered so far is saved."
    />
  );
}
