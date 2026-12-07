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
  className,
  panelClassName,
  defaultOpen = false,
  trigger,
  children,
}: {
  /** The panel's accessible name. */
  label: string;
  width?: number;
  align?: "start" | "end";
  className?: string;
  panelClassName?: string;
  defaultOpen?: boolean;
  trigger: (props: PopoverTriggerProps) => ReactNode;
  children: ReactNode;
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
      const left = align === "end" ? rect.right - width : rect.left;
      const maxLeft = Math.max(EDGE, window.innerWidth - width - EDGE);
      const maxTop = Math.max(EDGE, window.innerHeight - height - EDGE);
      setPosition({
        top: Math.min(Math.max(EDGE, rect.bottom + EDGE), maxTop),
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
  }, [open, align, width]);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !panelRef.current?.contains(target)) {
        close(false);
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
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={label}
            tabIndex={-1}
            style={{ top: position?.top ?? -1000, left: position?.left ?? -1000, width }}
            className={cn(
              "fixed z-50 rounded-card border border-hairline bg-raised text-left shadow-none outline-none",
              panelClassName ?? "p-4",
            )}
          >
            {children}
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
