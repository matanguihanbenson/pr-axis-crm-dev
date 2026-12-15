"use client";

import { Toast } from "@astryxdesign/core/Toast";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { TOAST_EXIT_MS, TOAST_META, type ToastRecord, type ToastType } from "@/lib/toast";

const COLLAPSED_STEP = 10;
const COLLAPSED_SCALE = 0.96;
const COLLAPSED_OPACITY = [1, 0.85, 0.7, 0.55, 0.4];
const EXPANDED_GAP = 8;
const MOVE_MS = 250;
/** Before the first measurement, so the stack never paints at zero height. */
const ESTIMATED_CARD_HEIGHT = 68;

/**
 * Astryx 0.7.17 types its card as info or error only, so the card carries the
 * urgency while the toast's own type keeps driving the icon, colour and
 * duration. A future Astryx that adds success and warning types can map them
 * here in one place.
 */
const ASTRYX_TYPE: Record<ToastType, "info" | "error"> = {
  success: "info",
  warning: "info",
  info: "info",
  loading: "info",
  error: "error",
};

/**
 * Astryx stacks toasts in a rising list. This is the deck that replaces it:
 * cards overlap while collapsed, expand into a readable list on hover or tap,
 * and hold at most five. Astryx still draws each card.
 */
export function ToastStack({
  toasts,
  exiting,
  onDismiss,
}: {
  toasts: ToastRecord[];
  exiting: ReadonlySet<string>;
  onDismiss: (id: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cardNodes = useRef(new Map<string, HTMLDivElement>());
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [isHovering, setIsHovering] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isTouch, setIsTouch] = useState(false);

  useEffect(() => {
    setIsTouch(window.matchMedia("(hover: none)").matches);
  }, []);

  useEffect(() => {
    if (toasts.length === 0) setIsExpanded(false);
  }, [toasts.length]);

  useLayoutEffect(() => {
    if (toasts.length === 0) return;

    const observer = new ResizeObserver((entries) => {
      setHeights((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.toastId;
          if (!id) continue;
          const height = Math.round(entry.contentRect.height);
          if (height > 0 && next[id] !== height) {
            next[id] = height;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });

    for (const node of cardNodes.current.values()) observer.observe(node);
    return () => observer.disconnect();
  }, [toasts]);

  useEffect(() => {
    if (!isExpanded || !isTouch) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setIsExpanded(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [isExpanded, isTouch]);

  const registerCard = useCallback((id: string) => {
    return (node: HTMLDivElement | null) => {
      if (node) cardNodes.current.set(id, node);
      else cardNodes.current.delete(id);
    };
  }, []);

  if (toasts.length === 0) return null;

  // Hover opens the deck on a mouse, tap sets the same state on touch, and
  // keyboard focus opens it from the handler above.
  const isOpen = isExpanded || isHovering;
  const paused = isOpen;
  let cursor = 0;
  const placed = toasts.map((toast, index) => {
    const height = heights[toast.id] ?? ESTIMATED_CARD_HEIGHT;
    const top = isOpen ? cursor : index * COLLAPSED_STEP;
    if (isOpen) cursor += height + EXPANDED_GAP;
    return { toast, index, top };
  });
  const front = toasts[0];
  const stackHeight = isOpen
    ? Math.max(cursor - EXPANDED_GAP, 0)
    : (front ? (heights[front.id] ?? ESTIMATED_CARD_HEIGHT) : 0) +
      (toasts.length - 1) * COLLAPSED_STEP;

  return (
    <div
      ref={rootRef}
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      // Above a page's own sticky bars, below a dialog's backdrop.
      className="fixed bottom-4 left-4 right-4 z-50 transition-[height] duration-[250ms] ease-out md:left-auto md:right-4 md:w-[22.5rem] motion-reduce:transition-none"
      style={{ height: stackHeight > 0 ? stackHeight : undefined }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setIsHovering(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setIsHovering(false);
      }}
      // Keyboard users get the list too, since they cannot hover. A pointer
      // click never matches :focus-visible, so pressing a control in the stack
      // does not open it.
      onFocusCapture={(event) => {
        if (event.target instanceof Element && event.target.matches(":focus-visible")) {
          setIsExpanded(true);
        }
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsExpanded(false);
        }
      }}
      onClick={(event) => {
        if (!isTouch) return;
        if (event.target instanceof Element && event.target.closest("button, a")) return;
        setIsExpanded((value) => !value);
      }}
    >
      {placed.map(({ toast, index, top }) => {
        const isLeaving = exiting.has(toast.id);
        const isFront = index === 0;

        return (
          <div
            key={toast.id}
            data-toast-id={toast.id}
            ref={registerCard(toast.id)}
            className="absolute inset-x-0 top-0 transition-[transform,opacity] ease-out motion-reduce:transition-none"
            style={{
              transform: `translate(${isLeaving ? "24px" : "0px"}, ${top}px) scale(${
                isOpen || isFront ? 1 : COLLAPSED_SCALE
              })`,
              // Every card is fully readable once the stack opens.
              opacity: isLeaving ? 0 : isOpen ? 1 : (COLLAPSED_OPACITY[index] ?? 0.4),
              zIndex: toasts.length - index,
              pointerEvents: isOpen || isFront ? "auto" : "none",
              transitionDuration: `${isLeaving ? TOAST_EXIT_MS : MOVE_MS}ms`,
            }}
          >
            <ToastCard
              toast={toast}
              paused={paused}
              count={isFront && !isOpen ? toasts.length : 0}
              isLeaving={isLeaving}
              onDismiss={() => onDismiss(toast.id)}
            />
          </div>
        );
      })}
    </div>
  );
}

/**
 * Astryx draws the card, the trailing slot and the close button. The icon, the
 * title and the message go in its body slot, and the count badge and the
 * action go in its end slot, which sits next to the close button.
 */
function ToastCard({
  toast,
  paused,
  count,
  isLeaving,
  onDismiss,
}: {
  toast: ToastRecord;
  paused: boolean;
  count: number;
  isLeaving: boolean;
  onDismiss: () => void;
}) {
  const meta = TOAST_META[toast.type];
  const Icon = toast.icon ?? meta.icon;
  useAutoDismiss(toast, paused, onDismiss);

  return (
    <Toast
      type={ASTRYX_TYPE[toast.type]}
      body={
        <span className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full"
            style={{
              color: meta.colour,
              backgroundColor: `color-mix(in srgb, ${meta.colour} 16%, transparent)`,
            }}
          >
            <Icon
              size={16}
              strokeWidth={2}
              className={toast.type === "loading" ? "animate-spin motion-reduce:animate-none" : undefined}
            />
          </span>

          <span className="min-w-0">
            <span className="block text-sm font-semibold">{toast.title}</span>
            {toast.message ? (
              <span className="mt-0.5 block text-[0.8125rem] leading-snug opacity-80">
                {toast.message}
              </span>
            ) : null}
          </span>
        </span>
      }
      endContent={
        count > 1 || toast.action ? (
          <span className="flex items-center gap-1">
            {count > 1 ? (
              <span
                className="mr-1 flex size-5 items-center justify-center rounded-full text-[0.6875rem] font-semibold tabular-nums"
                style={{ backgroundColor: "color-mix(in srgb, currentColor 15%, transparent)" }}
              >
                {count}
              </span>
            ) : null}

            {toast.action ? (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick();
                  onDismiss();
                }}
                className="rounded-control px-1.5 py-0.5 text-xs font-medium hover:underline"
                style={{ color: "var(--accent)" }}
              >
                {toast.action.label}
              </button>
            ) : null}
          </span>
        ) : undefined
      }
      isAutoHide={false}
      autoHideDuration={0}
      isExiting={isLeaving}
      onDismiss={onDismiss}
    />
  );
}

/**
 * Remaining time survives a pause, so hovering the stack does not restart a
 * toast's life when the pointer leaves.
 */
function useAutoDismiss(toast: ToastRecord, paused: boolean, onDismiss: () => void) {
  const { duration } = toast;
  const remaining = useRef(duration ?? 0);
  const startedAt = useRef<number | null>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    if (duration == null || paused) return;

    startedAt.current = Date.now();
    const timer = window.setTimeout(() => dismiss.current(), Math.max(remaining.current, 0));

    return () => {
      window.clearTimeout(timer);
      if (startedAt.current != null) {
        remaining.current = Math.max(remaining.current - (Date.now() - startedAt.current), 0);
        startedAt.current = null;
      }
    };
  }, [duration, paused]);
}
