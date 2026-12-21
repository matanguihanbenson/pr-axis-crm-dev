import { cn } from "@/lib/utils/cn";

/**
 * The one loading panel: the page shell paints at once and only this area
 * fills in. It keeps the app's surface, hairline and control radius, so a
 * waiting panel sits in the same frame as the content it replaces.
 */
export function PanelSkeleton({
  label,
  compact = false,
}: {
  label: string;
  compact?: boolean;
}) {
  return (
    <section
      className={cn(
        "rounded-card border border-hairline bg-surface motion-safe:animate-pulse",
        compact ? "h-20" : "h-44",
      )}
      aria-busy="true"
      aria-label={label}
    />
  );
}
