import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/**
 * One titled group inside the Admin actions tab: an icon, a short description,
 * optional status on the right, and the group's own controls below.
 */
export function ActionPanel({
  icon: Glyph,
  title,
  description,
  meta,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-control border border-hairline bg-bg p-4">
      <header className="mb-4 flex items-start justify-between gap-3 border-b border-hairline pb-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-control border border-hairline bg-raised text-accent">
            <Glyph className="size-4" strokeWidth={1.75} aria-hidden />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink">{title}</h3>
            <p className="mt-0.5 text-xs text-muted">{description}</p>
          </div>
        </div>
        {meta ? <div className="shrink-0">{meta}</div> : null}
      </header>
      <div className="space-y-3">{children}</div>
    </section>
  );
}
