"use client";

import { useSyncExternalStore } from "react";

/**
 * The lesson page marks each block with `data-block-index`; the tutor uses it
 * to scroll to and highlight the block it's on, and to guess which block a
 * vague doubt ("what does this mean?") is about.
 */
const ACTIVE_ATTR = "data-tutor-active";
/** Below the sticky 44px page header, with a little room. */
const HEADER_CLEARANCE_PX = 64;

/** Next can keep a hidden copy of a page mounted, so only rendered blocks count. */
const isRendered = (el: HTMLElement) => el.getClientRects().length > 0;

function blockElement(index: number): HTMLElement | null {
  const matches = document.querySelectorAll<HTMLElement>(`[data-block-index="${index}"]`);
  return [...matches].find(isRendered) ?? null;
}

export function highlightBlock(index: number | null) {
  document
    .querySelectorAll<HTMLElement>(`[${ACTIVE_ATTR}]`)
    .forEach((el) => el.removeAttribute(ACTIVE_ATTR));
  if (index !== null) blockElement(index)?.setAttribute(ACTIVE_ATTR, "");
}

export function scrollToBlock(index: number) {
  const el = blockElement(index);
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const top = el.getBoundingClientRect().top + window.scrollY - HEADER_CLEARANCE_PX;
  window.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
}

/** The block nearest the top of the screen, or null on a page with none. */
export function visibleBlockIndex(): number | null {
  const blocks = document.querySelectorAll<HTMLElement>("[data-block-index]");
  for (const el of blocks) {
    if (!isRendered(el)) continue;
    if (el.getBoundingClientRect().bottom > HEADER_CLEARANCE_PX) {
      return Number(el.dataset.blockIndex);
    }
  }
  return null;
}

const WIDE_QUERY = "(min-width: 1024px)";

function subscribeWide(onChange: () => void) {
  const mql = window.matchMedia(WIDE_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

/** Wide enough for the lesson and the tutor side by side. */
export function useWideLayout(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}
