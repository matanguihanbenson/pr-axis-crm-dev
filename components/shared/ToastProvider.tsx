"use client";

import {
  Component,
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { ToastStack } from "./ToastStack";
import {
  TOAST_ACTION_MS,
  TOAST_EXIT_MS,
  TOAST_MAX,
  TOAST_META,
  type ToastInput,
  type ToastRecord,
} from "@/lib/toast";

export type ToastContextValue = {
  toasts: ToastRecord[];
  exiting: ReadonlySet<string>;
  show: (input: ToastInput) => string | undefined;
  dismiss: (id: string) => void;
};

export const ToastContext = createContext<ToastContextValue | null>(null);

function resolveDuration(input: ToastInput): number | null {
  if (input.duration !== undefined) return input.duration;
  if (input.type === "error") return null;
  if (input.action) return TOAST_ACTION_MS;
  return TOAST_META[input.type].duration;
}

/**
 * A toast is feedback, never a dependency: if the stack throws, the page keeps
 * working and the failure is logged.
 */
class ToastErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("The toast stack failed to render. The action still completed.", error, info);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const [exiting, setExiting] = useState<ReadonlySet<string>>(() => new Set());
  const exitTimers = useRef(new Map<string, number>());

  useEffect(() => {
    const timers = exitTimers.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const dismiss = useCallback((id: string) => {
    if (exitTimers.current.has(id)) return;
    setExiting((prev) => new Set(prev).add(id));
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
      setExiting((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      exitTimers.current.delete(id);
    }, TOAST_EXIT_MS);
    exitTimers.current.set(id, timer);
  }, []);

  const show = useCallback((input: ToastInput): string | undefined => {
    const title = input.title?.trim();
    if (!title) {
      console.error("A toast was dropped because it has no title.", input);
      return undefined;
    }

    const record: ToastRecord = {
      ...input,
      title,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      duration: resolveDuration(input),
    };

    // The same action fired twice refreshes the toast it already showed, so a
    // double click restarts the timer instead of stacking a duplicate.
    setToasts((prev) => {
      const others = prev.filter(
        (toast) => !(toast.title === record.title && toast.message === record.message),
      );
      return [record, ...others].slice(0, TOAST_MAX);
    });
    return record.id;
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ toasts, exiting, show, dismiss }),
    [toasts, exiting, show, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastErrorBoundary>
        <ToastStack toasts={toasts} exiting={exiting} onDismiss={dismiss} />
      </ToastErrorBoundary>
    </ToastContext.Provider>
  );
}
