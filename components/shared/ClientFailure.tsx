import { PageError, PanelError } from "./PageError";
import { AppError, type ErrorCode } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";

type FailureInput = AppError | { code: ErrorCode; message?: string };

function toAppError(error: FailureInput): AppError {
  if (error instanceof AppError) return error;
  return new AppError(error.code, error.message ? { detail: { message: error.message } } : undefined);
}

/**
 * A client page that cannot render. It logs the failure, then shows the shared
 * card with Try again, Open Support and the reference. The code and the
 * technical detail stay in the log, as the client gets plain language only.
 */
export async function ClientPageFailure({
  error,
  tenantId,
  module,
}: {
  error: FailureInput;
  tenantId?: string | null;
  module?: string | null;
}) {
  const failure = await logPageFailure(toAppError(error), { tenantId, module });
  return <PageError failure={failure} />;
}

/** One part of a client page failed and the rest of the page still renders. */
export async function ClientPanelFailure({
  error,
  tenantId,
  module,
}: {
  error: FailureInput;
  tenantId?: string | null;
  module?: string | null;
}) {
  const failure = await logPageFailure(toAppError(error), { tenantId, module });
  return <PanelError failure={failure} />;
}
