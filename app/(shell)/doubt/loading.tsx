import { DoubtSkeleton } from "./DoubtParts";

/** Route-level fallback for navigating into /doubt (incl. a topic switch). */
export default function Loading() {
  return <DoubtSkeleton />;
}
