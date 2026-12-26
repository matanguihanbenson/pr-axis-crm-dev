import Link from "next/link";
import { cn } from "@/lib/utils/cn";

/**
 * The one link switcher in the app: a small row of links where the current
 * view is the raised chip. The page builds the hrefs, so the switch survives a
 * refresh and can be shared.
 */
export function ViewSwitcher({
  label,
  items,
}: {
  /** The switcher's accessible name, such as "Pipeline views". */
  label: string;
  items: readonly { value: string; label: string; href: string; isActive: boolean }[];
}) {
  return (
    <nav
      aria-label={label}
      className="flex max-w-full flex-wrap items-center gap-1 rounded-control border border-hairline bg-surface p-0.5"
    >
      {items.map((item) => (
        <Link
          key={item.value}
          href={item.href}
          aria-current={item.isActive ? "page" : undefined}
          className={cn(
            "touch-target min-h-11 flex flex-auto items-center justify-center rounded-control px-2.5 py-1 text-xs",
            item.isActive ? "bg-raised font-semibold text-ink" : "text-muted hover:text-ink",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
