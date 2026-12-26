"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils/cn";

const OPEN_EVENT = "pr-axis:popover-open";
const EDGE = 8;

export type PopoverTriggerProps = {
  ref: RefObject<HTMLButtonElement | null>;
  isOpen: boolean;
  toggle: () => void;
};

/**
 * The one anchored popover in the app. It opens on click, closes on Escape, on
 * a click outside and on a second click on the trigger, and only one is open at
 * a time. The panel lives in a body portal so cards painted later cannot cover
 * it, and it stays inside the viewport.
 */
export function Popover({
  label,
  width = 288,
  align = "start",
  placement = "bottom",
  className,
  panelClassName,
  defaultOpen = false,
  trigger,
  children,
}: {
  /** The panel's accessible name. */
  label: string;
  /** A number is pixels; a string is any CSS length, so a caller can pass rem. */
  width?: number | string;
  align?: "start" | "end";
  /** Which side of the trigger the panel opens on. */
  placement?: "bottom" | "top";
  className?: string;
  panelClassName?: string;
  defaultOpen?: boolean;
  trigger: (props: PopoverTriggerProps) => ReactNode;
  /** Panel content. A function receives a close action, for a Close button. */
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const instanceId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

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

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    function place() {
      const trigger = triggerRef.current;
      if (!trigger) return;

      const rect = trigger.getBoundingClientRect();
      const height = panelRef.current?.offsetHeight ?? 0;
      // The width can be a rem string, so the placement maths needs the
      // measured panel, not the prop.
      const panelWidth = panelRef.current?.offsetWidth ?? 0;
      const left = align === "end" ? rect.right - panelWidth : rect.left;
      const maxLeft = Math.max(EDGE, window.innerWidth - panelWidth - EDGE);
      const maxTop = Math.max(EDGE, window.innerHeight - height - EDGE);
      // A footer trigger opens upward so the panel does not run off the bottom.
      const wantedTop = placement === "top" ? rect.top - height - EDGE : rect.bottom + EDGE;
      setPosition({
        top: Math.min(Math.max(EDGE, wantedTop), maxTop),
        left: Math.min(Math.max(left, EDGE), maxLeft),
      });
    }

    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, align, placement, width]);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      // Astryx layers (a Selector's list, for one) use the native popover
      // attribute and mount in the top layer, so they can sit outside this
      // panel in the DOM while they belong to a control inside it. A click in
      // one is not a click outside, and closing here would unmount the option
      // before its own click runs.
      if (target instanceof Element && target.closest("[popover]")) return;
      close(false);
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
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={label}
            tabIndex={-1}
            style={{
              top: position?.top ?? -1000,
              left: position?.left ?? -1000,
              width,
              maxWidth: `calc(100vw - ${EDGE * 2}px)`,
            }}
            className={cn(
              "fixed z-50 rounded-card border border-hairline bg-raised text-left shadow-none outline-none",
              panelClassName ?? "p-4",
            )}
          >
            {typeof children === "function" ? children(() => close(true)) : children}
          </div>,
          document.body,
        )
      : null;

  return (
    <span className={className ?? "relative inline-flex align-middle"}>
      {trigger({
        ref: triggerRef,
        isOpen: open,
        toggle: () => {
          const next = !open;
          // Dispatch outside the state updater: React may run updaters during
          // render, and a listener that closes another popover must not update
          // that component mid-render.
          if (next) {
            window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: instanceId }));
          }
          setOpen(next);
        },
      })}
      {panel}
    </span>
  );
}
