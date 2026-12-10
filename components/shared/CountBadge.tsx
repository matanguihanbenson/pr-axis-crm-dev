import { cn } from "@/lib/utils/cn";

/**
 * The one unread count circle. The number sits inside its own span because the
 * digit box has no descender: centering the box leaves the number low, so the
 * text alone moves up 1px and the circle stays on its anchor.
 */
export function CountBadge({ count, className }: { count: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid h-4 min-w-4 place-items-center rounded-full bg-accent px-0.5 text-[0.5625rem] font-semibold leading-none tabular-nums text-bg",
        className,
      )}
    >
      <span className="translate-y-[-0.0625rem]">{count > 99 ? "99+" : count}</span>
    </span>
  );
}
