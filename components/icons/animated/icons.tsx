import { cn } from "@/lib/utils";
import { SolarGlyph } from "..";
import { IconSvg, box, move, type AnimatedIconProps } from "./base";

/** Rotates a quarter turn when an ancestor with `group` is hovered. */
export function PlusIcon({ className, ...props }: AnimatedIconProps) {
  return (
    <IconSvg
      className={cn(move, "group-hover:rotate-90", className)}
      {...props}
    >
      <SolarGlyph name="add" />
    </IconSvg>
  );
}

export function PinIcon({ className, ...props }: AnimatedIconProps) {
  return (
    <IconSvg
      className={cn(
        move,
        "origin-bottom group-hover:-rotate-[18deg]",
        className,
      )}
      {...props}
    >
      <SolarGlyph name="pin" />
    </IconSvg>
  );
}

const swap =
  "transition-[transform,opacity] duration-(--dur-base) ease-(--ease-out) motion-reduce:transition-none";

/** The copy glyph gives way to a check while `copied` is true. */
export function CopyCheckIcon({
  copied = false,
  className,
  ...props
}: AnimatedIconProps & { copied?: boolean }) {
  return (
    <IconSvg className={className} {...props}>
      <SolarGlyph
        name="copy"
        className={cn(box, swap, copied && "scale-[0.7] opacity-0")}
      />
      <SolarGlyph
        name="check"
        className={cn(box, swap, !copied && "scale-[0.6] opacity-0")}
      />
    </IconSvg>
  );
}

/** Points right, rotates to point down while `open`. */
export function ChevronIcon({
  open = false,
  className,
  ...props
}: AnimatedIconProps & { open?: boolean }) {
  return (
    <IconSvg className={cn(move, open && "rotate-90", className)} {...props}>
      <SolarGlyph name="alt-arrow-right" />
    </IconSvg>
  );
}

export function ArrowRightIcon({ className, ...props }: AnimatedIconProps) {
  return (
    <IconSvg
      className={cn(move, "group-hover:translate-x-0.5", className)}
      {...props}
    >
      <SolarGlyph name="arrow-right" />
    </IconSvg>
  );
}

/** Tips over slightly when an ancestor with `group` is hovered. */
export function TrashIcon({ className, ...props }: AnimatedIconProps) {
  return (
    <IconSvg
      className={cn(
        move,
        "origin-bottom group-hover:-rotate-[8deg]",
        className,
      )}
      {...props}
    >
      <SolarGlyph name="trash-bin-trash" />
    </IconSvg>
  );
}

/** Flickers on hover, or continuously when `active`. */
export function FlameIcon({
  active = false,
  className,
  ...props
}: AnimatedIconProps & { active?: boolean }) {
  return (
    <IconSvg
      className={cn(
        "origin-bottom motion-reduce:animate-none motion-reduce:transform-none group-hover:animate-[lp-flicker_900ms_ease-in-out_infinite]",
        active && "animate-[lp-flicker_1400ms_ease-in-out_infinite]",
        className,
      )}
      {...props}
    >
      <SolarGlyph name="fire" />
    </IconSvg>
  );
}

/** Morphs between a sun (light), a moon (dark) and a monitor (system). */
export function ThemeIcon({
  theme,
  className,
  ...props
}: AnimatedIconProps & { theme: "system" | "light" | "dark" }) {
  const morph =
    "transition-[transform,opacity] duration-[400ms] ease-(--ease-out) motion-reduce:transition-none";
  return (
    <IconSvg className={className} {...props}>
      <SolarGlyph
        name="sun"
        className={cn(
          box,
          morph,
          theme !== "light" && "scale-50 rotate-90 opacity-0",
        )}
      />
      <SolarGlyph
        name="moon"
        className={cn(
          box,
          morph,
          theme !== "dark" && "scale-50 -rotate-[60deg] opacity-0",
        )}
      />
      <SolarGlyph
        name="monitor"
        className={cn(
          box,
          morph,
          theme !== "system" && "scale-50 translate-y-1 opacity-0",
        )}
      />
    </IconSvg>
  );
}

/** The left panel shrinks while `collapsed`. */
export function SidebarToggleIcon({
  collapsed = false,
  className,
  ...props
}: AnimatedIconProps & { collapsed?: boolean }) {
  return (
    <IconSvg className={className} {...props}>
      <path
        fill="currentColor"
        opacity={0.5}
        d="M20.83 19.83C22 18.66 22 16.77 22 13v-2c0-3.77 0-5.66-1.17-6.83C19.66 3 17.77 3 14 3h-4c-.08 0-.92 0-1 0v18h5c3.77 0 5.66 0 6.83-1.17Z"
      />
      <path
        fill="currentColor"
        d="M2 11v2c0 3.77 0 5.66 1.17 6.83.98.97 3.2 1.14 5.83 1.16V3.01c-2.64.02-4.85.19-5.83 1.16C2 5.34 2 7.23 2 11Z"
        className={cn(
          "origin-left [transform-box:fill-box] transition-transform duration-(--dur-slow) ease-(--ease-out) motion-reduce:transition-none",
          collapsed && "scale-x-[0.35]",
        )}
      />
    </IconSvg>
  );
}

/** Tilts the lens when an ancestor with `group` is hovered. */
export function SearchIcon({ className, ...props }: AnimatedIconProps) {
  return (
    <IconSvg
      className={cn(move, "group-hover:-rotate-12", className)}
      {...props}
    >
      <SolarGlyph name="magnifer" />
    </IconSvg>
  );
}
