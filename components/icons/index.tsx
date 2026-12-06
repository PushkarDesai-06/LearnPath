import type { ComponentProps, ComponentType } from "react";
import { cn } from "@/lib/utils";
import { SOLAR, type SolarName } from "./solar-paths";

export type IconProps = ComponentProps<"svg">;
export type IconComponent = ComponentType<IconProps>;

export function SolarGlyph({
  name,
  ...props
}: ComponentProps<"g"> & { name: SolarName }) {
  return <g {...props} dangerouslySetInnerHTML={{ __html: SOLAR[name] }} />;
}

export function IconFrame({ className, children, ...props }: IconProps) {
  const labelled = Boolean(props["aria-label"]);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={24}
      height={24}
      fill="none"
      aria-hidden={labelled ? undefined : true}
      role={labelled ? "img" : undefined}
      className={cn("shrink-0", className)}
      {...props}
    >
      {children}
    </svg>
  );
}

function solarIcon(name: SolarName, displayName: string): IconComponent {
  function Icon(props: IconProps) {
    return (
      <IconFrame {...props}>
        <SolarGlyph name={name} />
      </IconFrame>
    );
  }
  Icon.displayName = displayName;
  return Icon;
}

export function Loader2Icon({ className, ...props }: IconProps) {
  return (
    <IconFrame className={cn("animate-spin", className)} {...props}>
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="2.5"
        opacity=".3"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </IconFrame>
  );
}

export const Archive = solarIcon("archive", "Archive");
export const ArchiveRestore = solarIcon("archive-up", "ArchiveRestore");
export const ArrowLeft = solarIcon("arrow-left", "ArrowLeft");
export const ArrowRight = solarIcon("arrow-right", "ArrowRight");
export const ArrowUp = solarIcon("arrow-up", "ArrowUp");
export const ArrowUpRight = solarIcon("arrow-right-up", "ArrowUpRight");
export const BookCheck = solarIcon("book-check", "BookCheck");
export const BookOpen = solarIcon("book-bookmark", "BookOpen");
export const Check = solarIcon("check", "Check");
export const CheckIcon = solarIcon("check", "CheckIcon");
export const ChevronDown = solarIcon("alt-arrow-down", "ChevronDown");
export const ChevronLeft = solarIcon("alt-arrow-left", "ChevronLeft");
export const ChevronRight = solarIcon("alt-arrow-right", "ChevronRight");
export const ChevronRightIcon = solarIcon(
  "alt-arrow-right",
  "ChevronRightIcon",
);
export const CircleChevronLeft = solarIcon(
  "round-alt-arrow-left",
  "CircleChevronLeft",
);
export const CircleChevronRight = solarIcon(
  "round-alt-arrow-right",
  "CircleChevronRight",
);
export const ChevronUp = solarIcon("alt-arrow-up", "ChevronUp");
export const ChevronsUpDown = solarIcon("sort-vertical", "ChevronsUpDown");
export const CircleAlert = solarIcon("danger-circle", "CircleAlert");
export const CircleCheck = solarIcon("check-circle", "CircleCheck");
export const CircleCheckIcon = solarIcon("check-circle", "CircleCheckIcon");
export const CircleHelp = solarIcon("question-circle", "CircleHelp");
export const CircleX = solarIcon("close-circle", "CircleX");
export const Clock = solarIcon("clock-circle", "Clock");
export const Copy = solarIcon("copy", "Copy");
export const CornerDownLeft = solarIcon("arrow-to-down-left", "CornerDownLeft");
export const Download = solarIcon("download-minimalistic", "Download");
export const Eye = solarIcon("eye", "Eye");
export const EyeOff = solarIcon("eye-closed", "EyeOff");
export const FlaskConical = solarIcon("test-tube", "FlaskConical");
export const Focus = solarIcon("full-screen", "Focus");
export const Footprints = solarIcon("walking", "Footprints");
export const GraduationCap = solarIcon("square-academic-cap", "GraduationCap");
export const Home = solarIcon("home-2", "Home");
export const InfoIcon = solarIcon("info-circle", "InfoIcon");
export const Keyboard = solarIcon("keyboard", "Keyboard");
export const Layers = solarIcon("layers", "Layers");
export const LayoutDashboard = solarIcon("widget-2", "LayoutDashboard");
export const LayoutGrid = solarIcon("widget", "LayoutGrid");
export const Lightbulb = solarIcon("lightbulb-bolt", "Lightbulb");
export const List = solarIcon("list", "List");
export const ListOrdered = solarIcon("list-check", "ListOrdered");
export const Lock = solarIcon("lock-keyhole", "Lock");
export const LogOut = solarIcon("logout-2", "LogOut");
export const Maximize2 = solarIcon("maximize", "Maximize2");
export const Menu = solarIcon("hamburger-menu", "Menu");
export const MessageCircle = solarIcon("chat-round", "MessageCircle");
export const MessageCircleQuestionMark = solarIcon(
  "chat-round-question-mark",
  "MessageCircleQuestionMark",
);
export const MessagesSquare = solarIcon("dialog-2", "MessagesSquare");
export const Minimize2 = solarIcon("minimize", "Minimize2");
export const Monitor = solarIcon("monitor", "Monitor");
export const Moon = solarIcon("moon", "Moon");
export const MoreHorizontal = solarIcon("menu-dots", "MoreHorizontal");
export const MousePointerClick = solarIcon("cursor-click", "MousePointerClick");
export const OctagonXIcon = solarIcon("close-circle", "OctagonXIcon");
export const PanelLeft = solarIcon("panel-left", "PanelLeft");
export const PanelLeftIcon = solarIcon("panel-left", "PanelLeftIcon");
export const Pause = solarIcon("pause-circle", "Pause");
export const PencilLine = solarIcon("pen", "PencilLine");
export const Pin = solarIcon("pin", "Pin");
export const PinOff = solarIcon("pin-off", "PinOff");
export const Play = solarIcon("play-circle", "Play");
export const Plus = solarIcon("add", "Plus");
export const RefreshCw = solarIcon("refresh", "RefreshCw");
export const RotateCcw = solarIcon("restart", "RotateCcw");
export const RotateCw = solarIcon("refresh", "RotateCw");
export const Route = solarIcon("routing-2", "Route");
export const Search = solarIcon("magnifer", "Search");
export const SearchIcon = solarIcon("magnifer", "SearchIcon");
export const Settings = solarIcon("settings", "Settings");
export const SkipForward = solarIcon("skip-next", "SkipForward");
export const SlidersHorizontal = solarIcon("tuning-2", "SlidersHorizontal");
export const Sparkles = solarIcon("magic-stick-3", "Sparkles");
export const Sprout = solarIcon("leaf", "Sprout");
export const SquareArrowOutUpRight = solarIcon(
  "square-arrow-right-up",
  "SquareArrowOutUpRight",
);
export const SquareCode = solarIcon("code-square", "SquareCode");
export const SquarePen = solarIcon("pen-new-square", "SquarePen");
export const Sun = solarIcon("sun", "Sun");
export const SunMoon = solarIcon("sun-2", "SunMoon");
export const Target = solarIcon("target", "Target");
export const Trash2 = solarIcon("trash-bin-trash", "Trash2");
export const TriangleAlertIcon = solarIcon(
  "danger-triangle",
  "TriangleAlertIcon",
);
export const X = solarIcon("close", "X");
export const XIcon = solarIcon("close", "XIcon");
