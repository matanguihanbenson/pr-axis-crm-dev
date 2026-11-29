"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const OPEN_EVENT = "pr-axis:info-popover-open";
const PANEL_WIDTH = 288;
const PANEL_GAP = 8;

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
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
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

  // The panel lives in a body portal, so cards painted later cannot cover it.
  // Its position is measured from the trigger and kept in view on scroll.
  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    function place() {
      const trigger = triggerRef.current;
      if (!trigger) return;

      const rect = trigger.getBoundingClientRect();
      const left = align === "end" ? rect.right - PANEL_WIDTH : rect.left;
      const maxLeft = Math.max(PANEL_GAP, window.innerWidth - PANEL_WIDTH - PANEL_GAP);
      setPosition({
        top: rect.bottom + PANEL_GAP,
        left: Math.min(Math.max(left, PANEL_GAP), maxLeft),
      });
    }

    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        close(true);
      }
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  useEffect(() => {
    if (open && position) panelRef.current?.focus();
  }, [open, position]);

  const panel =
    open && position && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={title}
            tabIndex={-1}
            style={{ top: position.top, left: position.left }}
            className="fixed z-50 w-72 rounded-card border border-hairline bg-raised p-4 text-left shadow-none outline-none"
          >
            <p className="text-xs font-semibold text-ink">{title}</p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">{body}</p>
          </div>,
          document.body,
        )
      : null;

  return (
    <span ref={rootRef} className="relative inline-flex align-middle">
      <button
        ref={triggerRef}
        type="button"
        aria-label={title ? `About ${label ?? title}` : "More information"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          const next = !open;
          // Dispatch outside the state updater: React may run updaters during
          // render, and a listener that closes another popover must not update
          // that component mid-render.
          if (next) {
            window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: instanceId }));
          }
          setOpen(next);
        }}
        className="flex h-4 w-4 items-center justify-center rounded-full border border-hairline text-[10px] font-semibold leading-none text-muted transition-colors hover:border-muted hover:text-ink"
      >
        ?
      </button>
      {panel}
    </span>
  );
}
