import type { ReactNode } from "react";
import { AppError, userMessage, type ErrorCode } from "@/lib/errors";

/**
 * The one error display. A client sees plain language and no code. Pass
 * `showCode` only on admin and setup screens, where the code and the technical
 * detail are what the reader needs.
 */
export function ErrorBox({
  error,
  showCode = false,
  action,
}: {
  error: AppError | { code: ErrorCode; message?: string };
  showCode?: boolean;
  action?: ReactNode;
}) {
  const detail = error instanceof AppError ? error.detail : undefined;
  const technical =
    error instanceof AppError ? error.message : (error.message ?? "");
  const message = showCode ? technical : userMessage(error.code);

  return (
    <div
      role="alert"
      className="rounded-card border border-danger/30 bg-danger/5 px-4 py-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm text-ink">{message}</p>
        {showCode ? (
          <span className="rounded bg-danger/10 px-1.5 py-0.5 font-mono text-[11px] text-danger">
            {error.code}
          </span>
        ) : null}
      </div>
      {showCode && detail && Object.keys(detail).length > 0 ? (
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-control bg-bg/60 p-2 font-mono text-[11px] text-muted">
          {JSON.stringify(detail, null, 2)}
        </pre>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
