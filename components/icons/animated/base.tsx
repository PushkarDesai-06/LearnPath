import * as React from "react";
import { cn } from "@/lib/utils";
import { IconFrame } from "..";

export type AnimatedIconProps = Omit<React.ComponentProps<"svg">, "children">;

export const move =
  "transition-transform duration-(--dur-slow) ease-(--ease-out) motion-reduce:transition-none motion-reduce:transform-none";

export const box = "origin-center [transform-box:fill-box]";

export function IconSvg({ className, ...props }: React.ComponentProps<"svg">) {
  return <IconFrame className={cn("size-4", className)} {...props} />;
}
