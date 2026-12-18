import type { ReactNode } from "react";
import { Aperture } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const BRAND_LINE =
  "Leads, contacts, pipeline, bookings, invoices and email in one calm place.";

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2 text-ink">
      <Aperture
        aria-hidden
        className={cn("shrink-0 text-accent", compact ? "size-4" : "size-5")}
      />
      <span
        className={cn(
          "font-semibold tracking-tight",
          compact ? "text-sm leading-5" : "text-lg leading-6",
        )}
      >
        PR-AXIS
      </span>
    </span>
  );
}

function LoginPreview() {
  return (
    <div
      aria-hidden="true"
      className="w-full max-w-lg rounded-card border border-hairline bg-surface p-4"
    >
      <div className="flex items-center gap-2 border-b border-hairline pb-3">
        <span className="size-2 rounded-full bg-accent" />
        <span className="h-1.5 w-16 rounded-full bg-hairline" />
        <span className="h-5 w-14 rounded-control border border-hairline bg-raised" />
        <span className="ml-auto h-5 w-20 rounded-control border border-hairline bg-raised" />
      </div>
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-4 pt-4">
        <div className="space-y-2.5 border-r border-hairline pr-3">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex items-center gap-2">
              <span
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  row === 0 ? "bg-accent" : "bg-hairline",
                )}
              />
              <span
                className={cn(
                  "h-1.5 rounded-full",
                  row === 0 ? "w-8 bg-muted/50" : "w-10 bg-hairline",
                )}
              />
            </div>
          ))}
        </div>
        <div className="min-w-0 space-y-3">
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((column) => (
              <div
                key={column}
                className="rounded-control border border-hairline bg-bg p-2"
              >
                <span className="block h-1.5 w-8 rounded-full bg-muted/50" />
                <div className="mt-2 space-y-1.5">
                  <span className="block h-5 rounded-control border border-hairline bg-surface" />
                  {column < 2 ? (
                    <span className="block h-5 rounded-control border border-hairline bg-surface" />
                  ) : null}
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 rounded-control border border-hairline bg-bg px-3 py-2">
            <span className="size-4 shrink-0 rounded-full border border-hairline bg-accent/20" />
            <div className="min-w-0 flex-1 space-y-1">
              <span className="block h-1.5 w-24 max-w-full rounded-full bg-muted/40" />
              <span className="block h-1.5 w-16 max-w-full rounded-full bg-hairline" />
            </div>
            <span className="h-1.5 w-8 shrink-0 rounded-full bg-accent/70" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function LoginShell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-bg">
      <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-[minmax(0,1fr)_30rem]">
        <div className="flex min-w-0 flex-col bg-bg lg:border-r lg:border-hairline">
          <div className="border-b border-hairline px-4 py-4 lg:hidden">
            <BrandMark compact />
            <p className="mt-1 text-xs leading-4 text-muted">{BRAND_LINE}</p>
          </div>
          <div className="mx-auto hidden w-full max-w-xl flex-1 flex-col justify-between gap-10 px-8 py-10 lg:flex xl:px-12 xl:py-14">
            <div>
              <BrandMark />
              <p className="mt-3 max-w-sm text-sm leading-6 text-muted">{BRAND_LINE}</p>
            </div>
            <LoginPreview />
          </div>
        </div>
        <div className="flex min-w-0 items-center justify-center bg-surface px-4 py-8 sm:px-8 lg:min-h-dvh lg:px-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>
    </main>
  );
}
