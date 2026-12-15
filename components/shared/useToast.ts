"use client";

import { useContext, useMemo } from "react";
import { ToastContext } from "./ToastProvider";
import type { ToastInput, ToastType } from "@/lib/toast";

type Extras = Pick<ToastInput, "icon" | "duration" | "action">;

export type ToastApi = {
  show: (input: ToastInput) => string | undefined;
  dismiss: (id: string) => void;
  success: (title: string, message?: string, extras?: Extras) => void;
  error: (title: string, message?: string, extras?: Extras) => void;
  warning: (title: string, message?: string, extras?: Extras) => void;
  info: (title: string, message?: string, extras?: Extras) => void;
};

/**
 * The only way to show a toast. Outside the provider a toast is a no-op that
 * logs, so a missing provider can never break the action that called it.
 */
export function useToast(): ToastApi {
  const context = useContext(ToastContext);

  if (!context) {
    if (process.env.NODE_ENV !== "production") {
      throw new Error("useToast must be used inside ToastProvider");
    }
    console.error("useToast was called outside ToastProvider. Toasts are disabled.");
  }

  // Only the two stable functions are read, so a toast object never changes
  // identity when the list changes and an effect cannot re-fire itself.
  const show = context?.show;
  const dismiss = context?.dismiss;

  return useMemo<ToastApi>(() => {
    const emit = (input: ToastInput): string | undefined => {
      if (show) return show(input);
      console.error(
        `useToast was called outside ToastProvider, so this toast was not shown: ${input.title}`,
      );
      return undefined;
    };

    const shorthand =
      (type: ToastType) => (title: string, message?: string, extras?: Extras) =>
        emit({ type, title, message, ...extras });

    return {
      show: emit,
      dismiss: dismiss ?? (() => {}),
      success: shorthand("success"),
      error: shorthand("error"),
      warning: shorthand("warning"),
      info: shorthand("info"),
    };
  }, [show, dismiss]);
}
