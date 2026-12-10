"use client";

import { Info } from "lucide-react";
import { Popover } from "./Popover";

/** The one info button in the app: a compact info icon that opens a popover. */
export function InfoPopover({
  title,
  body,
  label,
  align = "start",
}: {
  title: string;
  body: string;
  /** The feature this explains, used for the button's accessible name. */
  label?: string;
  align?: "start" | "end";
}) {
  return (
    <Popover
      label={title}
      align={align}
      trigger={({ ref, isOpen, toggle }) => (
        <button
          ref={ref}
          type="button"
          aria-label={title ? `About ${label ?? title}` : "More information"}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          onClick={toggle}
          className="inline-flex size-4 shrink-0 touch-target items-center justify-center text-muted transition-colors hover:text-ink"
        >
          <Info className="size-3.5" aria-hidden />
        </button>
      )}
    >
      <p className="text-xs font-semibold text-ink">{title}</p>
      <p className="mt-1.5 text-xs leading-relaxed text-muted">{body}</p>
    </Popover>
  );
}
