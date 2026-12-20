"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { copyLinkText, QUOTE_CLIENT_LINK } from "@/lib/quote-client-link";

export function CopyClientLinkButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const resetTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    };
  }, []);

  async function copy() {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    setFailed(false);
    const ok = await copyLinkText(value);
    if (!ok) {
      setCopied(false);
      setFailed(true);
      return;
    }
    setCopied(true);
    resetTimer.current = window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        className="min-h-11"
        onClick={() => void copy()}
      >
        {copied ? QUOTE_CLIENT_LINK.copied : QUOTE_CLIENT_LINK.press}
      </Button>
      {failed ? (
        <p role="alert" className="w-full text-xs text-muted">
          {QUOTE_CLIENT_LINK.failed}
        </p>
      ) : null}
    </>
  );
}
