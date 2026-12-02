"use client";

import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ILLUSTRATION = { width: 1200, height: 625 };

/** Fades the image edges so its background melts into the page in both themes. */
const EDGE_FADE =
  "[mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent),linear-gradient(to_bottom,transparent,black_8%,black_92%,transparent)] [mask-composite:intersect]";

export interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
  homeHref?: string;
  homeLabel?: string;
  /** Server error digest, shown so a report can be matched to the Vercel logs. */
  digest?: string;
  className?: string;
}

export function ErrorState({
  title = "Something went wrong",
  description = "We hit a snag loading this page. Your progress is saved, so nothing is lost.",
  onRetry,
  homeHref = "/topics",
  homeLabel = "Go to your topics",
  digest,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "mx-auto flex w-full max-w-md flex-col items-center gap-5 px-4 py-12 text-center",
        className,
      )}
    >
      <div className={cn("w-full max-w-[380px]", EDGE_FADE)}>
        <Image
          src="/errors/error-light.webp"
          alt=""
          {...ILLUSTRATION}
          sizes="380px"
          loading="eager"
          className="h-auto w-full dark:hidden"
        />
        <Image
          src="/errors/error-dark.webp"
          alt=""
          {...ILLUSTRATION}
          sizes="380px"
          loading="eager"
          className="hidden h-auto w-full dark:block"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <h1 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {onRetry && <Button onClick={onRetry}>Try again</Button>}
        <Button asChild variant={onRetry ? "outline" : "default"}>
          <Link href={homeHref}>{homeLabel}</Link>
        </Button>
      </div>
      {digest && (
        <p className="font-mono text-[11px] text-faint">Reference: {digest}</p>
      )}
    </div>
  );
}
