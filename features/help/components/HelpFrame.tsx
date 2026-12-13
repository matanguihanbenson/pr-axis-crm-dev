"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { HelpPanel } from "./HelpPanel";

/**
 * The help frame. The page bar is passed in, so every help page uses the same
 * shared header as the rest of the client area. Below it, the search and the
 * tree hold the left column, the article sits in the middle, and an optional
 * rail holds the related reading. Under 56.25rem the left column is a panel
 * behind the Topics button; under 80rem the rail drops under the article and
 * its separator is not drawn.
 */
export function HelpFrame({
  header,
  rail,
  panel,
  children,
}: {
  header: ReactNode;
  rail?: ReactNode;
  /** The left column. The client help uses the default; the admin help passes its own tree. */
  panel?: ReactNode;
  children: ReactNode;
}) {
  const frameRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const bar = frame?.querySelector("header");
    if (!frame || !bar) return;

    // A wrapped description makes the sticky sidebar's offset taller than the minimum.
    const syncOffset = () => {
      frame.style.setProperty("--help-bar", `${bar.getBoundingClientRect().height}px`);
    };
    syncOffset();
    const observer = new ResizeObserver(syncOffset);
    observer.observe(bar, { box: "border-box" });
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frameRef} className="min-[56.25rem]:[--help-bar:var(--spacing-page-header)]">
      {header}

      {/* The columns stretch to the row height, which gives the sticky side its
          travel, and the fixed minimum keeps the separators on screen when the
          article is short. */}
      <div className="min-[56.25rem]:grid min-[56.25rem]:min-h-[calc(100dvh-var(--help-bar)-1.5rem)] min-[56.25rem]:grid-cols-[18rem_1px_minmax(0,1fr)] min-[56.25rem]:gap-x-5 min-[80rem]:grid-cols-[18rem_1px_minmax(0,1fr)_1px_17rem]">
        {/* The sticky box is the grid item itself. A sticky element inside a
            grid item that is only as tall as its content has nothing to travel
            in, which is why the nav alone never stuck. Its own scroll keeps the
            last topic reachable on a short screen. */}
        <div
          data-help-column
          className="mb-4 min-w-0 min-[56.25rem]:sticky min-[56.25rem]:top-[var(--help-bar)] min-[56.25rem]:mb-0 min-[56.25rem]:max-h-[calc(100dvh-var(--help-bar)-1.5rem)] min-[56.25rem]:self-start min-[56.25rem]:overflow-y-auto min-[56.25rem]:pr-2"
        >
          {panel ?? <HelpPanel />}
        </div>

        <div
          aria-hidden
          data-help-separator
          className="hidden min-[56.25rem]:block min-[56.25rem]:bg-hairline"
        />

        <div className="min-w-0">{children}</div>

        {rail ? (
          <>
            <div
              aria-hidden
              data-help-rail-separator
              className="hidden min-[80rem]:block min-[80rem]:bg-hairline"
            />
            <div className="mt-8 min-w-0 min-[80rem]:mt-0 min-[80rem]:sticky min-[80rem]:top-[var(--help-bar)] min-[80rem]:max-h-[calc(100dvh-var(--help-bar)-1.5rem)] min-[80rem]:self-start min-[80rem]:overflow-y-auto">
              {rail}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
