import Link from "next/link";
import { LogoLockup } from "@/components/brand/Logo";
import { ErrorState } from "@/components/errors/ErrorState";

export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 px-4">
      <Link
        href="/"
        aria-label="LearnPath home"
        className="rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
      >
        <LogoLockup />
      </Link>
      <ErrorState
        title="Page not found"
        description="This page doesn't exist, or it was moved or deleted."
      />
    </main>
  );
}
