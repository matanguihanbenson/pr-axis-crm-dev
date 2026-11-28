"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

const OPEN_EVENT = "pr-axis:info-popover-open";

/**
 * The one info button in the app. A circled question mark that opens a popover
 * on click, closes on Escape, on a click outside and on a second click, and is
 * keyboard accessible. Only one popover is open at a time.
 */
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
  const [open, setOpen] = useState(false);
  const instanceId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    function onOtherOpen(event: Event) {
      const detail = (event as CustomEvent<string>).detail;
      if (detail !== instanceId) setOpen(false);
    }
    window.addEventListener(OPEN_EVENT, onOtherOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOtherOpen);
  }, [instanceId]);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        close(true);
      }
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  return (
    <span ref={rootRef} className="relative inline-flex align-middle">
      <button
        ref={triggerRef}
        type="button"
        aria-label={title ? `About ${label ?? title}` : "More information"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen((value) => {
            const next = !value;
            if (next) window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: instanceId }));
            return next;
          });
        }}
        className="flex h-4 w-4 items-center justify-center rounded-full border border-hairline text-[10px] font-semibold leading-none text-muted transition-colors hover:border-muted hover:text-ink"
      >
        ?
      </button>
      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={title}
          tabIndex={-1}
          className={
            "absolute top-6 z-50 w-72 rounded-card border border-hairline bg-raised p-4 text-left shadow-none outline-none " +
            (align === "end" ? "right-0" : "left-0")
          }
        >
          <p className="text-xs font-semibold text-ink">{title}</p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">{body}</p>
        </div>
      ) : null}
    </span>
  );
}
