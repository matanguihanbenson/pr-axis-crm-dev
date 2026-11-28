"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { setAppearanceAction } from "@/lib/theme/actions";
import { applyTheme, modeLabels, themeLabels, type ModeId, type ThemeId } from "@/lib/themes";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { useToast } from "./useToast";

export type AppearanceScope = "tenant" | "admin";

type AppearanceContextValue = {
  theme: ThemeId;
  mode: ModeId;
  scope: AppearanceScope;
  canWrite: boolean;
  pending: boolean;
  error: string | null;
  setTheme: (theme: ThemeId) => void;
  setMode: (mode: ModeId) => void;
};

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function useAppearance(): AppearanceContextValue {
  const value = useContext(AppearanceContext);
  if (!value) {
    throw new Error("useAppearance must be used inside AppearanceProvider");
  }
  return value;
}

/**
 * Holds the appearance for one app. The server rendered the saved values, so
 * a change applies to the theme root immediately and rolls back to the
 * previous pair if the save fails.
 */
export function AppearanceProvider({
  initialTheme,
  initialMode,
  canWrite,
  scope,
  children,
}: {
  initialTheme: ThemeId;
  initialMode: ModeId;
  canWrite: boolean;
  scope: AppearanceScope;
  children: ReactNode;
}) {
  const [appearance, setAppearance] = useState({ theme: initialTheme, mode: initialMode });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  // The server already painted these values on the app's theme element. This
  // mirrors them onto the document root once hydrated so overlays that mount
  // outside that element open in the active palette.
  useEffect(() => {
    applyTheme(initialTheme, initialMode);
  }, [initialTheme, initialMode]);

  const save = useCallback(
    (next: { theme: ThemeId; mode: ModeId }) => {
      if (!canWrite || pending) return;

      const previous = appearance;
      applyTheme(next.theme, next.mode);
      setAppearance(next);
      setPending(true);
      setError(null);

      void setAppearanceAction({ scope, theme: next.theme, mode: next.mode })
        .then((result) => {
          if (result.ok) {
            const themeChanged = next.theme !== previous.theme;
            toast.show(
              themeChanged
                ? TOAST_COPY.themeChanged(themeLabels[next.theme], modeLabels[next.mode])
                : TOAST_COPY.modeChanged(modeLabels[next.mode], next.mode),
            );
            return;
          }
          applyTheme(previous.theme, previous.mode);
          setAppearance(previous);
          setError(result.error);
          toast.show(
            toastFailed("change the appearance", result.error ?? "The appearance was not saved."),
          );
        })
        .catch((cause: unknown) => {
          applyTheme(previous.theme, previous.mode);
          setAppearance(previous);
          const message = `The appearance was not saved. ${cause instanceof Error ? cause.message : "The save could not reach the server."}`;
          setError(message);
          toast.show(toastFailed("change the appearance", message));
        })
        .finally(() => setPending(false));
    },
    [appearance, canWrite, pending, scope, toast],
  );

  const value = useMemo<AppearanceContextValue>(
    () => ({
      theme: appearance.theme,
      mode: appearance.mode,
      scope,
      canWrite,
      pending,
      error,
      setTheme: (theme) => save({ theme, mode: appearance.mode }),
      setMode: (mode) => save({ theme: appearance.theme, mode }),
    }),
    [appearance, canWrite, error, pending, save, scope],
  );

  return (
    <AppearanceContext.Provider value={value}>
      {error ? (
        <div
          role="alert"
          className="border-b border-danger/30 bg-danger/10 px-4 py-2 text-xs text-ink"
        >
          {error}
        </div>
      ) : null}
      {children}
    </AppearanceContext.Provider>
  );
}
