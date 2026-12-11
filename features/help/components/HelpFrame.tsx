import type { ReactNode } from "react";
import { HelpPanel } from "./HelpPanel";

/**
 * The help frame. The page bar is passed in, so every help page uses the same
 * shared header as the rest of the client area. Below it, the search and the
 * tree hold the left column and the article takes the rest. Under 56.25rem the
 * left column is a panel behind the Topics button, and a picked link closes it.
 */
export function HelpFrame({
  header,
  children,
}: {
  header: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-[56.25rem]:[--help-bar:4.75rem]">
      {header}

      {/* The columns stretch to the row height, which gives the sticky tree the
          travel it needs, and the fixed minimum keeps the separator on screen
          when the article is short. */}
      <div className="min-[56.25rem]:grid min-[56.25rem]:min-h-[calc(100dvh-var(--help-bar)-1.5rem)] min-[56.25rem]:grid-cols-[18rem_1px_minmax(0,1fr)] min-[56.25rem]:gap-x-5">
        {/* The sticky box is the grid item itself. A sticky element inside a
            grid item that is only as tall as its content has nothing to travel
            in, which is why the nav alone never stuck. Its own scroll keeps the
            last topic reachable on a short screen. */}
        <div
          data-help-column
          className="mb-4 min-w-0 min-[56.25rem]:sticky min-[56.25rem]:top-[var(--help-bar)] min-[56.25rem]:mb-0 min-[56.25rem]:max-h-[calc(100dvh-var(--help-bar)-1.5rem)] min-[56.25rem]:self-start min-[56.25rem]:overflow-y-auto min-[56.25rem]:pr-2"
        >
          <HelpPanel />
        </div>

        <div
          aria-hidden
          data-help-separator
          className="hidden min-[56.25rem]:block min-[56.25rem]:bg-hairline"
        />

        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
