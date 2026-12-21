"use client";

import { useEffect, useRef, useState } from "react";

const SCRIPT_ID = "cf-turnstile-script";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
      size?: "normal" | "compact";
      theme?: "light" | "dark" | "auto";
    },
  ) => string;
  remove: (widgetId: string) => void;
};

function turnstileApi(): TurnstileApi | null {
  return (window as unknown as { turnstile?: TurnstileApi }).turnstile ?? null;
}

/**
 * The Cloudflare Turnstile challenge. It is drawn only when the site key is
 * set, so a business without keys still gets a working form.
 */
export function TurnstileWidget({
  siteKey,
  onToken,
}: {
  siteKey: string;
  onToken: (token: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (turnstileApi()) {
      setReady(true);
      return;
    }
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      const loaded = () => setReady(true);
      existing.addEventListener("load", loaded);
      return () => existing.removeEventListener("load", loaded);
    }
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.addEventListener("load", () => setReady(true));
    document.head.appendChild(script);
  }, []);

  useEffect(() => {
    const api = turnstileApi();
    if (!ready || !container.current || !api) return;
    if (widget.current) return;
    widget.current = api.render(container.current, {
      sitekey: siteKey,
      callback: onToken,
      "expired-callback": () => onToken(""),
      "error-callback": () => onToken(""),
      size: "normal",
      theme: "auto",
    });
    return () => {
      const current = turnstileApi();
      if (widget.current && current) current.remove(widget.current);
      widget.current = null;
    };
  }, [ready, siteKey, onToken]);

  return <div ref={container} className="min-h-11" />;
}
