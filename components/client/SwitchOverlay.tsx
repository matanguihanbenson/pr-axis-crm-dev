"use client";

import { Aperture } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

/** Minimum time the overlay stays readable even when the switch returns at once. */
export const SWITCH_OVERLAY_MIN_MS = 400;
export const SWITCH_OVERLAY_FADE_MS = 200;

export function SwitchOverlay({
  businessName,
  logoUrl,
  isLeaving,
}: {
  businessName: string;
  logoUrl: string | null;
  isLeaving: boolean;
}) {
  const overlay = (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-bg p-6 text-center transition-opacity duration-200 ease-out motion-reduce:transition-none ${
        isLeaving ? "opacity-0" : "opacity-100"
      }`}
    >
      {logoUrl ? (
        <img
          src={logoUrl}
          alt=""
          className="max-h-24 max-w-64 rounded-control object-contain"
        />
      ) : (
        <div className="flex items-center gap-2 text-ink">
          <Aperture className="size-8" aria-hidden />
          <span className="text-xl font-semibold">pr-axis</span>
        </div>
      )}
      <p className="text-xs text-muted">{`Switching to ${businessName}...`}</p>
    </div>
  );

  if (typeof document === "undefined") return overlay;
  return createPortal(overlay, document.body);
}

type SwitchOverlayTarget = {
  businessName: string;
  logoUrl: string | null;
};

type SwitchOverlayApi = {
  show: (target: SwitchOverlayTarget) => void;
  finish: () => void;
  hide: () => void;
};

const SwitchOverlayContext = createContext<SwitchOverlayApi | null>(null);

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

export function SwitchOverlayProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<SwitchOverlayTarget | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const fadeTimer = useRef<number | null>(null);

  const hide = useCallback(() => {
    if (fadeTimer.current !== null) {
      window.clearTimeout(fadeTimer.current);
      fadeTimer.current = null;
    }
    setIsLeaving(false);
    setTarget(null);
  }, []);

  const show = useCallback((next: SwitchOverlayTarget) => {
    if (fadeTimer.current !== null) {
      window.clearTimeout(fadeTimer.current);
      fadeTimer.current = null;
    }
    setIsLeaving(false);
    setTarget(next);
  }, []);

  const finish = useCallback(() => {
    setIsLeaving(true);
    if (prefersReducedMotion()) {
      hide();
      return;
    }
    if (fadeTimer.current !== null) window.clearTimeout(fadeTimer.current);
    fadeTimer.current = window.setTimeout(() => {
      fadeTimer.current = null;
      setIsLeaving(false);
      setTarget(null);
    }, SWITCH_OVERLAY_FADE_MS);
  }, [hide]);

  useEffect(() => {
    return () => {
      if (fadeTimer.current !== null) {
        window.clearTimeout(fadeTimer.current);
        fadeTimer.current = null;
      }
    };
  }, []);

  const api = useMemo<SwitchOverlayApi>(() => ({ show, finish, hide }), [show, finish, hide]);

  return (
    <SwitchOverlayContext.Provider value={api}>
      {children}
      {target ? (
        <SwitchOverlay
          businessName={target.businessName}
          logoUrl={target.logoUrl}
          isLeaving={isLeaving}
        />
      ) : null}
    </SwitchOverlayContext.Provider>
  );
}

export function useSwitchOverlay(): SwitchOverlayApi {
  const context = useContext(SwitchOverlayContext);
  if (!context) {
    throw new Error("useSwitchOverlay must be used inside SwitchOverlayProvider");
  }
  return context;
}
