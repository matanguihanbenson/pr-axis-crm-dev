"use client";

import { useEffect, useState } from "react";
import { PageError } from "@/components/shared/PageError";
import { adminFailureDetail, type PageFailure } from "@/lib/errors/copy";
import { logPageCrashAction } from "@/lib/errors/page-actions";

/**
 * The admin route boundary. The admin sees the same words as the client, plus
 * the code and the thrown message, and the reference that points at the row.
 */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [failure, setFailure] = useState<PageFailure | null>(null);

  useEffect(() => {
    let live = true;
    logPageCrashAction({ message: error.message, digest: error.digest })
      .catch(() => null)
      .then((next) => {
        if (live && next) setFailure(next);
      });
    return () => {
      live = false;
    };
  }, [error.message, error.digest]);

  return (
    <div className="mx-auto max-w-xl py-10">
      <PageError
        failure={failure ?? { reference: null, logged: false }}
        onReset={reset}
        showDetail
        code="CRM_PAGE_LOAD_FAILED"
        detail={adminFailureDetail("CRM_PAGE_LOAD_FAILED", error.message, error.digest ?? null)}
      />
    </div>
  );
}
