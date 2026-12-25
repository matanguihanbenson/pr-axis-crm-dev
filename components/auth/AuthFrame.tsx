import type { ReactNode } from "react";
import { Aperture } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const BRAND_LINE =
  "Leads, contacts, pipeline, bookings, invoices and email in one calm place.";

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 text-ink">
      <span
        className={cn(
          "flex shrink-0 items-center justify-center rounded-control border border-hairline bg-surface text-accent",
          compact ? "size-7" : "size-9",
        )}
      >
        <Aperture aria-hidden className={compact ? "size-4" : "size-5"} />
      </span>
      <span
        className={cn(
          "font-semibold tracking-tight",
          compact ? "text-sm leading-5" : "text-base leading-6",
        )}
      >
        PR-AXIS
      </span>
    </span>
  );
}

function AxisBackdrop({ compact = false }: { compact?: boolean }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {compact ? (
        <>
          <span className="absolute inset-y-0 left-1/3 border-l border-hairline opacity-70" />
          <span className="absolute inset-y-0 left-2/3 border-l border-hairline opacity-40" />
          <span className="absolute inset-x-0 top-1/2 border-t border-hairline opacity-60" />
          <Aperture
            className="absolute -bottom-10 -right-6 size-28 text-accent/15"
            strokeWidth={0.75}
          />
        </>
      ) : (
        <>
          <span className="absolute inset-y-0 left-1/4 border-l border-hairline opacity-70" />
          <span className="absolute inset-y-0 left-1/2 border-l border-hairline opacity-40" />
          <span className="absolute inset-y-0 left-3/4 border-l border-hairline opacity-60" />
          <span className="absolute inset-x-0 top-1/4 border-t border-hairline opacity-50" />
          <span className="absolute inset-x-0 top-1/2 border-t border-hairline opacity-70" />
          <span className="absolute inset-x-0 top-3/4 border-t border-hairline opacity-40" />
          <Aperture
            className="absolute -bottom-24 -right-20 size-96 text-accent/10"
            strokeWidth={0.6}
          />
        </>
      )}
    </div>
  );
}

function WorkspacePreview() {
  const railRows = [0, 1, 2, 3, 4];
  const columns = [0, 1, 2];

  return (
    <div aria-hidden="true" className="relative w-full max-w-md">
      <div className="rounded-card border border-hairline bg-surface p-3">
        <div className="flex items-center gap-2 border-b border-hairline pb-3">
          <Aperture className="size-4 shrink-0 text-accent" />
          <span className="h-1.5 w-12 rounded-full bg-ink/50" />
          <span className="ml-auto h-1.5 w-8 rounded-full bg-hairline" />
          <span className="h-5 w-14 rounded-control border border-hairline bg-raised" />
          <span className="size-5 rounded-control border border-hairline bg-accent/15" />
        </div>

        <div className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-3 pt-3">
          <div className="space-y-1.5 border-r border-hairline pr-2.5">
            {railRows.map((row) => (
              <div
                key={row}
                className={cn(
                  "flex items-center gap-1.5 rounded-control px-1.5 py-1.5",
                  row === 0 && "bg-accent/10",
                )}
              >
                <span
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    row === 0 ? "bg-accent" : "bg-hairline",
                  )}
                />
                <span
                  className={cn(
                    "h-1.5 rounded-full",
                    row === 0 ? "w-8 bg-accent/70" : "w-10 bg-hairline",
                  )}
                />
              </div>
            ))}
          </div>

          <div className="min-w-0 space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              {columns.map((item) => (
                <div
                  key={item}
                  className="rounded-control border border-hairline bg-bg p-2"
                >
                  <span className="block h-1.5 w-7 rounded-full bg-muted/50" />
                  <span
                    className={cn(
                      "mt-2 block h-2 rounded-full",
                      item === 0 ? "w-10 bg-accent" : "w-8 bg-muted/35",
                    )}
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {columns.map((column) => (
                <div
                  key={column}
                  className="rounded-control border border-hairline bg-bg p-2"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        column === 0 ? "bg-accent" : "bg-muted/50",
                      )}
                    />
                    <span className="h-1.5 w-8 rounded-full bg-muted/45" />
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {(column === 1 ? [0, 1, 2] : [0, 1]).map((card) => (
                      <div
                        key={card}
                        className={cn(
                          "rounded-control border bg-surface p-1.5",
                          column === 1 && card === 0
                            ? "border-accent/40"
                            : "border-hairline",
                        )}
                      >
                        <span className="block h-1.5 w-full rounded-full bg-muted/35" />
                        <span className="mt-1.5 block h-1.5 w-2/3 rounded-full bg-hairline" />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 rounded-control border border-hairline bg-bg px-2.5 py-2">
              <span className="size-5 shrink-0 rounded-control border border-hairline bg-accent/15" />
              <div className="min-w-0 flex-1 space-y-1">
                <span className="block h-1.5 w-24 max-w-full rounded-full bg-muted/45" />
                <span className="block h-1.5 w-16 max-w-full rounded-full bg-hairline" />
              </div>
              <span className="h-5 w-12 shrink-0 rounded-control bg-accent/15" />
            </div>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-5 -right-3 w-44 rounded-card border border-hairline bg-raised p-3">
        <div className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-accent motion-safe:animate-pulse" />
          <span className="h-1.5 w-16 rounded-full bg-muted/60" />
        </div>
        <div className="mt-2.5 space-y-1.5">
          <span className="block h-1.5 w-full rounded-full bg-hairline" />
          <span className="block h-1.5 w-2/3 rounded-full bg-hairline" />
        </div>
        <div className="mt-2.5 flex items-center gap-1.5">
          <span className="h-4 flex-1 rounded-control bg-accent/15" />
          <span className="size-4 rounded-control border border-hairline bg-surface" />
        </div>
      </div>
    </div>
  );
}

export function AuthFrame({
  children,
  topAction,
}: {
  children: ReactNode;
  topAction?: ReactNode;
}) {
  return (
    <main className="min-h-dvh bg-bg">
      <div className="grid min-h-dvh grid-cols-1 grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_30rem] lg:grid-rows-1">
        <div className="relative hidden min-w-0 flex-col overflow-hidden border-r border-hairline bg-bg lg:flex">
          <AxisBackdrop />
          <div className="relative flex flex-1 flex-col justify-between gap-8 px-8 py-10 xl:px-14 xl:py-12">
            <div>
              <BrandMark />
              <p className="mt-3 max-w-sm text-sm leading-6 text-muted">{BRAND_LINE}</p>
            </div>
            <div className="flex flex-1 items-center justify-center py-6">
              <WorkspacePreview />
            </div>
          </div>
        </div>

        <div className="relative overflow-hidden border-b border-hairline bg-bg px-4 py-4 lg:hidden">
          <AxisBackdrop compact />
          <div className="relative">
            <BrandMark compact />
            <p className="mt-1 max-w-xs text-xs leading-4 text-muted">{BRAND_LINE}</p>
          </div>
        </div>

        <div className="flex min-w-0 flex-col bg-surface">
          {topAction ? (
            <div className="flex min-w-0 justify-end px-4 pt-3 sm:px-8 lg:px-8 lg:pt-6">
              {topAction}
            </div>
          ) : null}
          <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8 lg:px-10 lg:py-10">
            <div className="w-full max-w-sm">{children}</div>
          </div>
        </div>
      </div>
    </main>
  );
}
