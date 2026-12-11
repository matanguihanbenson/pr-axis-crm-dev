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

      <div className="min-[56.25rem]:grid min-[56.25rem]:grid-cols-[18rem_minmax(0,1fr)] min-[56.25rem]:items-start min-[56.25rem]:gap-10">
        <div className="mb-4 min-w-0 min-[56.25rem]:mb-0">
          <HelpPanel />
        </div>

        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
