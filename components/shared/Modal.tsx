"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Dialog } from "@astryxdesign/core/Dialog";
import { X } from "lucide-react";

/**
 * The one modal shell. Astryx Dialog centers the panel and owns the backdrop,
 * focus trap and Escape handling; this adds the shared frame every modal in the
 * app uses: title and description, a full-width divider, the content, and an
 * optional footer behind its own full-width divider.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  width = 560,
  purpose = "form",
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** A number is pixels; a string is any CSS length, so a caller can pass rem. */
  width?: number | string;
  purpose?: "form" | "info";
  footer?: ReactNode;
  children?: ReactNode;
}) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const hasBody = children != null && children !== false;

  useEffect(() => {
    if (open) titleRef.current?.focus();
  }, [open]);

  return (
    // A dialog can sit inside a row that navigates on click, so a press inside
    // the panel must not reach the row's navigator.
    <Dialog
      isOpen={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      purpose={purpose}
      width={width}
      padding={0}
      aria-labelledby={titleId}
      style={{ position: "fixed", inset: 0, height: "fit-content", margin: "auto" }}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="flex min-h-0 flex-col">
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              ref={titleRef}
              tabIndex={-1}
              className="text-base font-semibold text-ink outline-none"
            >
              {title}
            </h2>
            {description ? <p className="mt-1 text-xs text-muted">{description}</p> : null}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex size-11 shrink-0 items-center justify-center rounded-control border border-hairline text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:size-8"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        {hasBody ? (
          <>
            <div className="border-t border-hairline" />
            <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-5 py-4">{children}</div>
          </>
        ) : null}

        {footer ? (
          <>
            <div className="border-t border-hairline" />
            <div className="flex shrink-0 flex-wrap justify-end gap-2 px-5 py-4">{footer}</div>
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
