"use client";

import { useEffect } from "react";
import "./globals.css";
import { ErrorState } from "@/components/errors/ErrorState";

/**
 * Last resort for a failure in the root layout itself. It replaces the whole
 * document, so the theme provider is gone: this mirrors next-themes' stored
 * choice (falling back to the OS) before paint to avoid a light flash in dark mode.
 */
const APPLY_STORED_THEME = `try{var t=localStorage.getItem("theme");if(t==="dark"||((!t||t==="system")&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function GlobalError({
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
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <head>
        <title>Something went wrong · LearnPath</title>
        <script dangerouslySetInnerHTML={{ __html: APPLY_STORED_THEME }} />
      </head>
      <body className="bg-background text-foreground flex min-h-full flex-col items-center justify-center">
        <ErrorState onRetry={retry} digest={error.digest} homeHref="/" homeLabel="Go home" />
      </body>
    </html>
  );
}
