"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { LessonView } from "@/lib/data/types";

const POLL_MS = 2500;
const SLOW_POLL_MS = 10_000;
/** Past one full server run (300 s) plus the stale-claim takeover window. */
const SLOW_AFTER_MS = 330_000;

/**
 * Shown while a lesson isn't written yet. The page itself was rendered with a
 * pure read; this island's FIRST request to `GET /api/lesson/[id]` is what
 * enqueues generation (render must not, since it can run on prefetch). It then
 * polls, and once the lesson is ready re-renders the server page, which now
 * has the content. `children` is the server-rendered "writing…" notice.
 *
 * It never gives up while waiting: the polls are also what restart a run that
 * died, and the server always ends in "ready" or "failed". A slow lesson only
 * gets a note and a slower poll.
 */
export function LessonPoller({
  lessonId,
  children,
}: {
  lessonId: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [canRetry, setCanRetry] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let cooldown: ReturnType<typeof setTimeout>;
    const slowAt = Date.now() + SLOW_AFTER_MS;

    const poll = () => {
      api<LessonView>(`/api/lesson/${lessonId}`)
        .then((res) => {
          if (!active) return;
          if (res.status === "ready") router.refresh();
          else if (res.status === "locked") router.refresh();
          else if (res.status === "failed") {
            setError(res.message);
            setFailed(true);
            setCanRetry(res.canRetry);
            setWaiting(res.retryAfterMs > 0);
            cooldown = setTimeout(() => setWaiting(false), res.retryAfterMs);
          }
          else {
            const isSlow = Date.now() >= slowAt;
            setSlow(isSlow);
            timer = setTimeout(poll, isSlow ? SLOW_POLL_MS : POLL_MS);
          }
        })
        .catch((err) => {
          if (!active) return;
          if (err instanceof ApiClientError && err.status === 401) {
            router.push("/login");
            return;
          }
          if (err instanceof ApiClientError && err.status === 403) {
            router.refresh();
            return;
          }
          setError(err instanceof Error ? err.message : "Failed to load lesson");
        });
    };
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(cooldown);
    };
  }, [lessonId, router, attempt]);

  async function retry() {
    setRetrying(true);
    try {
      if (failed) await api(`/api/lesson/${lessonId}`, { method: "POST" });
      setError("");
      setFailed(false);
      setSlow(false);
      setAttempt((a) => a + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not retry lesson");
    } finally {
      setRetrying(false);
    }
  }

  if (!error) {
    return (
      <>
        {children}
        {slow && (
          <p role="status" className="text-center text-sm text-muted-foreground">
            This is taking longer than usual. We&apos;ll keep trying.
          </p>
        )}
      </>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 py-24">
      <Alert variant="destructive" className="max-w-md">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
      {canRetry && <Button
        variant="secondary"
        disabled={waiting || retrying}
        onClick={retry}
      >
        {waiting ? "Please wait before retrying" : retrying ? "Retrying…" : "Retry"}
      </Button>}
    </div>
  );
}
