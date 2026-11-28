"use client";

import { useRouter } from "next/navigation";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";

const INTERACTIVE = "a, button, input, select, textarea, label, [role='menu'], [data-no-row-nav]";

/**
 * Row navigation for a server-rendered table. The rows cannot carry an event
 * handler, so one listener on the wrapper turns a click or Enter on a row with
 * data-row-href into a navigation. Links, buttons, and form controls inside the
 * row keep their own behavior.
 */
export function RowNavigator({ children }: { children: ReactNode }) {
  const router = useRouter();

  function target(event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>) {
    const element = event.target as HTMLElement | null;
    if (element?.closest(INTERACTIVE)) return null;
    return element?.closest<HTMLElement>("[data-row-href]") ?? null;
  }

  return (
    <div
      onClick={(event) => {
        const row = target(event);
        const href = row?.dataset.rowHref;
        if (href) router.push(href);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const row = target(event);
        const href = row?.dataset.rowHref;
        if (!href) return;
        event.preventDefault();
        router.push(href);
      }}
    >
      {children}
    </div>
  );
}
