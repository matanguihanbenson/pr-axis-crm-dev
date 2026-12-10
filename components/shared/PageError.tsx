import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import {
  failureEvidence,
  PAGE_ERROR_TITLE,
  PANEL_ERROR_TITLE,
  type PageFailure,
} from "@/lib/errors/copy";
import { TryAgainButton } from "./TryAgainButton";

/**
 * One honest failure card. It says what did not load, offers Try again, and
 * offers one way to reach support. It names a reference only when a log row
 * exists, and it says the error was logged only when that write succeeded.
 */
function FailureCard({
  title,
  body,
  failure,
  onReset,
  showDetail = false,
  code,
  detail,
  children,
}: {
  title: string;
  body: ReactNode;
  failure: PageFailure;
  onReset?: () => void;
  showDetail?: boolean;
  code?: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <div role="alert" className="rounded-card border border-danger/30 bg-danger/5 px-5 py-4">
      <p className="text-sm font-medium text-ink">{title}</p>
      <div className="mt-1 text-sm text-muted">{body}</div>
      {children}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <TryAgainButton onReset={onReset} />
        <Button href="/support/new" variant="secondary" size="sm">
          Open Support
        </Button>
      </div>
      <p className="mt-3 text-xs text-muted">{failureEvidence(failure)}</p>
      {showDetail && code ? (
        <div className="mt-3 border-t border-hairline pt-3">
          <p className="text-xs text-muted">{code}</p>
          {detail ? (
            <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded-control bg-bg/60 p-2 font-mono text-[0.6875rem] text-muted">
              {detail}
            </pre>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The whole page could not render. The shell is gone with it. */
export function PageError({
  failure,
  onReset,
  showDetail = false,
  code,
  detail,
}: {
  failure: PageFailure;
  onReset?: () => void;
  showDetail?: boolean;
  code?: string;
  detail?: string;
}) {
  return (
    <FailureCard
      title={PAGE_ERROR_TITLE}
      body="Nothing was changed. Try again. If it keeps happening, open Support."
      failure={failure}
      onReset={onReset}
      showDetail={showDetail}
      code={code}
      detail={detail}
    />
  );
}

/** One part of a page failed and the rest of the page still renders. */
export function PanelError({ failure }: { failure: PageFailure }) {
  return (
    <FailureCard
      title={PANEL_ERROR_TITLE}
      body="The rest of the page still works."
      failure={failure}
    />
  );
}
