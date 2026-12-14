"use client";

import { useRouter } from "next/navigation";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { rowLinkTarget } from "@/lib/rows/row-link";

/**
 * Row navigation for a server-rendered table. The rows cannot carry an event
 * handler, so one listener on the wrapper turns a click or Enter on a row with
 * data-row-href into a navigation. Links, buttons, and form controls inside the
 * row keep their own behavior.
 */
export function RowNavigator({ children }: { children: ReactNode }) {
  const router = useRouter();

  const target = (event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>) =>
    rowLinkTarget(event.target as HTMLElement | null);

  return (
    <div
      onClick={(event) => {
        const href = target(event);
        if (href) router.push(href);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const href = target(event);
        if (!href) return;
        event.preventDefault();
        router.push(href);
      }}
    >
      {children}
    </div>
  );
}
