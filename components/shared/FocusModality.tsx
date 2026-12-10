"use client";

import { useEffect } from "react";

/**
 * Chromium treats a text field as :focus-visible even when it was clicked, so a
 * CSS-only focus cue shows on every pointer click. This marks how the reader
 * arrived at the field; the stylesheet draws the neutral cue only for keyboard.
 */
export function FocusModality() {
  useEffect(() => {
    const root = document.documentElement;
    const setPointer = () => {
      root.dataset.focusModality = "pointer";
    };
    const KEYS = new Set(["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
    const setKeyboard = (event: KeyboardEvent) => {
      if (KEYS.has(event.key)) root.dataset.focusModality = "keyboard";
    };
    document.addEventListener("pointerdown", setPointer, true);
    document.addEventListener("touchstart", setPointer, true);
    document.addEventListener("keydown", setKeyboard, true);
    return () => {
      document.removeEventListener("pointerdown", setPointer, true);
      document.removeEventListener("touchstart", setPointer, true);
      document.removeEventListener("keydown", setKeyboard, true);
    };
  }, []);

  return null;
}
