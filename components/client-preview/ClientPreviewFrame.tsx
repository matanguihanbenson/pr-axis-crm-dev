import type { CSSProperties, ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { themeVariables } from "@/lib/themes";
import type { ClientPreviewDisplay } from "@/lib/db/client-preview";

export function ClientPreviewFrame({
  tenant,
  children,
}: {
  tenant: ClientPreviewDisplay;
  children: ReactNode;
}) {
  return (
    <div
      style={themeVariables(tenant.theme, tenant.mode) as CSSProperties}
      className="min-h-dvh bg-bg text-ink"
    >
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-center gap-3 border-b border-hairline pb-5">
          {tenant.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={tenant.logo_url}
              alt=""
              width={48}
              height={48}
              className="h-12 w-12 rounded-control object-contain"
            />
          ) : null}
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold text-ink">{tenant.business_name}</h1>
            <p className="text-sm text-muted">Client preview</p>
          </div>
        </header>

        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-warn/30 bg-warn/5 px-4 py-3"
        >
          <p className="text-sm font-medium text-ink">
            Preview: sample data, not your real data.
          </p>
          <Badge tone="warn">Sample data</Badge>
        </div>

        {children}
      </main>
    </div>
  );
}
