import type { ReactNode } from "react";
import { Aperture } from "lucide-react";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-4 py-10 sm:px-6">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-card border border-hairline bg-surface lg:grid-cols-2">
        <div className="flex flex-col p-6 sm:p-10 lg:p-12">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-control bg-ink text-bg">
              <Aperture className="size-4" />
            </span>
            <span className="text-base font-semibold tracking-tight text-ink">pr-axis</span>
          </div>

          <div className="flex flex-1 flex-col justify-center py-10">{children}</div>

          <div className="border-t border-hairline pt-4 lg:hidden">
            <p className="text-xs text-muted">CRM platform</p>
          </div>
        </div>

        <aside
          aria-hidden="true"
          className="relative hidden items-center justify-center overflow-hidden border-l border-hairline bg-raised lg:flex"
        >
          <div className="relative flex items-center justify-center">
            <span className="absolute size-80 rounded-full border border-hairline" />
            <span className="absolute size-52 rounded-full border border-hairline" />
            <span className="flex size-24 items-center justify-center rounded-card border border-hairline bg-surface text-ink">
              <Aperture className="size-10" strokeWidth={1.25} />
            </span>
          </div>
          <div className="absolute inset-x-12 bottom-12 border-t border-hairline pt-4">
            <p className="text-sm text-muted">CRM platform</p>
          </div>
        </aside>
      </div>
    </main>
  );
}
