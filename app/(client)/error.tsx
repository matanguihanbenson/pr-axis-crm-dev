"use client";

import { Button } from "@/components/ui/Button";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { toAppError } from "@/lib/errors";

export default function ClientError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const appError = toAppError(error);

  return (
    <div className="mx-auto max-w-xl py-10">
      <ErrorBox
        error={appError}
        showCode
        action={
          <Button variant="secondary" size="sm" onClick={reset}>
            Try again
          </Button>
        }
      />
    </div>
  );
}
