"use client";

import { useEffect, useState } from "react";
import { PageError } from "@/components/shared/PageError";
import type { PageFailure } from "@/lib/errors/copy";
import { logPageCrashAction } from "@/lib/errors/page-actions";

/**
 * The route boundary. The client layout stays around it, so the shell and the
 * navigation survive a page that cannot render. The reference appears only
 * after the health event write answers.
 */
export default function ClientError({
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
      />
    </div>
  );
}
