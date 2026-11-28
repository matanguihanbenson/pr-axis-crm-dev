"use client";

import { useEffect, useRef } from "react";
import { recordGuideViewAction } from "@/app/(client)/support/actions";
import type { GuideViewSource } from "@/lib/guides";

/**
 * A view is a page load, not a render. React runs a development effect twice,
 * so the ref keeps the second run from recording the same visit again.
 */
export function GuideViewRecorder({
  slug,
  source,
  sessionId,
}: {
  slug: string;
  source: GuideViewSource;
  sessionId: string | null;
}) {
  const recorded = useRef(false);

  useEffect(() => {
    if (recorded.current) return;
    recorded.current = true;
    // Analytics only, so a view that fails never interrupts reading the guide.
    void recordGuideViewAction({ slug, source, sessionId });
  }, [slug, source, sessionId]);

  return null;
}
