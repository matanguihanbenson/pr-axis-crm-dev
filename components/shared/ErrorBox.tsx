import type { ReactNode } from "react";
import { AppError, userMessage, type ErrorCode } from "@/lib/errors";

/**
 * The one warning display, for a condition the reader can still fix. It has the
 * same frame as `ErrorBox`, a title, a body and one action, so a warning never
 * becomes a one-off box on a page.
 */
export function Notice({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div role="status" className="rounded-card border border-warn/30 bg-warn/10 px-4 py-3">
      <p className="text-sm font-medium text-ink">{title}</p>
      <div className="mt-1 text-sm text-muted">{children}</div>
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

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
          <span className="rounded bg-danger/10 px-1.5 py-0.5 font-mono text-[0.6875rem] text-danger">
            {error.code}
          </span>
        ) : null}
      </div>
      {showCode && detail && Object.keys(detail).length > 0 ? (
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-control bg-bg/60 p-2 font-mono text-[0.6875rem] text-muted">
          {JSON.stringify(detail, null, 2)}
        </pre>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
