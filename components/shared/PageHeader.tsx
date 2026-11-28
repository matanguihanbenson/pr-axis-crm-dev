import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  info,
  actions,
}: {
  title: string;
  description?: string;
  /** An InfoPopover node for this screen's feature. */
  info?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold text-ink">{title}</h1>
          {info}
        </div>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
