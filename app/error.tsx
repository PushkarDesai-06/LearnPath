"use client";

import { useEffect } from "react";
import Link from "next/link";
import { LogoLockup } from "@/components/brand/Logo";
import { ErrorState } from "@/components/errors/ErrorState";

/**
 * Catches anything thrown below the root layout that no closer boundary handles,
 * including failures inside the route group layouts (the shell's user and
 * sidebar loads), so a learner never lands on the platform's bare error page.
 */
export default function RootError({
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
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 px-4">
      <Link
        href="/"
        aria-label="LearnPath home"
        className="rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
      >
        <LogoLockup />
      </Link>
      <ErrorState onRetry={retry} digest={error.digest} />
    </main>
  );
}
