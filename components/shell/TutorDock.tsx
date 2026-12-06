"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { GraduationCap, X } from "@/components/icons";
import { SidebarLinkRow } from "@/components/shell/SidebarRow";

const STORAGE_KEY = "lp-tutor-dock";

export interface DockedTutor {
  lessonId: string;
  title: string;
}

interface TutorDockValue {
  docked: DockedTutor | null;
  /** True while the tutor panel is showing on its lesson page. */
  panelOpen: boolean;
  dock: (tutor: DockedTutor) => void;
  undock: () => void;
  setPanelOpen: (open: boolean) => void;
}

const TutorDockContext = createContext<TutorDockValue | null>(null);

const CHANGE_EVENT = "lp-tutor-dock-change";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function parse(raw: string | null): DockedTutor | null {
  try {
    const value = raw ? (JSON.parse(raw) as Partial<DockedTutor>) : null;
    return value?.lessonId && value.title
      ? { lessonId: value.lessonId, title: value.title }
      : null;
  } catch {
    return null;
  }
}

function writeStored(value: DockedTutor | null) {
  try {
    if (value) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private windows can refuse storage; the row just won't survive a reload.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * Remembers the lesson whose tutor the learner left running, so a closed panel
 * lives on as a sidebar row. The session itself is stored server side; this is
 * only the shortcut back to it.
 */
export function TutorDockProvider({ children }: { children: ReactNode }) {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const docked = useMemo(() => parse(raw), [raw]);
  const [panelOpen, setPanelOpen] = useState(false);

  const dock = useCallback((tutor: DockedTutor) => writeStored(tutor), []);
  const undock = useCallback(() => writeStored(null), []);

  const value = useMemo(
    () => ({ docked, panelOpen, dock, undock, setPanelOpen }),
    [docked, panelOpen, dock, undock],
  );

  return <TutorDockContext.Provider value={value}>{children}</TutorDockContext.Provider>;
}

const OPEN_REQUEST_EVENT = "lp-tutor-open-request";

/**
 * Ask a lesson page that is already showing to open its tutor. Navigating to
 * the same lesson remounts nothing, so its `?tutor=1` alone would be ignored.
 */
function requestTutorOpen(lessonId: string) {
  window.dispatchEvent(new CustomEvent(OPEN_REQUEST_EVENT, { detail: lessonId }));
}

/** Calls `onRequest` whenever the sidebar asks this lesson's tutor to open. */
export function useTutorOpenRequests(lessonId: string, onRequest: () => void) {
  useEffect(() => {
    const listener = (event: Event) => {
      if ((event as CustomEvent<string>).detail === lessonId) onRequest();
    };
    window.addEventListener(OPEN_REQUEST_EVENT, listener);
    return () => window.removeEventListener(OPEN_REQUEST_EVENT, listener);
  }, [lessonId, onRequest]);
}

export function useTutorDock(): TutorDockValue {
  const value = useContext(TutorDockContext);
  if (!value) throw new Error("useTutorDock must be used inside TutorDockProvider");
  return value;
}

/** The sidebar row for a tutor that's running but out of view. */
export function SidebarTutorRow() {
  const pathname = usePathname();
  const { docked, panelOpen, undock } = useTutorDock();
  if (!docked) return null;
  const onItsLesson = pathname === `/learn/${docked.lessonId}`;
  if (onItsLesson && panelOpen) return null;

  return (
    <nav aria-label="Tutor" className="px-2 pt-2">
      <ul className="flex flex-col gap-px">
        <SidebarLinkRow
          href={`/learn/${docked.lessonId}?tutor=1`}
          icon={<GraduationCap />}
          label={`Tutor · ${docked.title}`}
          tooltip={{ detail: "Paused. Open to carry on." }}
          trailing={<span className="text-[11px] text-faint">Paused</span>}
          linkProps={onItsLesson ? { onClick: () => requestTutorOpen(docked.lessonId) } : undefined}
          menu={
            <button
              type="button"
              aria-label="Close tutor"
              onClick={undock}
              className="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-faint opacity-0 transition-opacity duration-(--dur-fast) group-hover/row:opacity-100 hover:bg-hover hover:text-foreground focus-visible:opacity-100 group-data-[rail=true]/rail:hidden"
            >
              <X className="size-3.5" />
            </button>
          }
        />
      </ul>
    </nav>
  );
}
