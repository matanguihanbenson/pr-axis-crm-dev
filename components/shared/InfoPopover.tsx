"use client";

import { Popover } from "./Popover";

/** The one info button in the app: a circled question mark that opens a popover. */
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
          className="flex h-4 w-4 items-center justify-center rounded-full border border-hairline text-[10px] font-semibold leading-none text-muted transition-colors hover:border-muted hover:text-ink"
        >
          ?
        </button>
      )}
    >
      <p className="text-xs font-semibold text-ink">{title}</p>
      <p className="mt-1.5 text-xs leading-relaxed text-muted">{body}</p>
    </Popover>
  );
}
