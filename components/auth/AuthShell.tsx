import type { ReactNode } from "react";
import { Aperture } from "lucide-react";

function Wordmark() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-control bg-ink text-bg">
        <Aperture className="size-4" aria-hidden />
      </span>
      <span className="text-base font-semibold tracking-tight text-ink">pr-axis</span>
    </div>
  );
}

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-bg px-4 py-8 sm:px-6">
      <Aperture
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-56 -right-56 size-[34rem] text-hairline"
        strokeWidth={0.5}
      />
      <div className="relative w-full max-w-sm rounded-card border border-hairline bg-surface p-6 sm:p-8">
        <div className="mb-8">
          <Wordmark />
        </div>
        {children}
      </div>
    </main>
  );
}
