import { PageError, PanelError } from "@/components/shared/PageError";
import { AppError, type ErrorCode } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";

type FailureInput = AppError | { code: ErrorCode; message?: string };

function toAppError(error: FailureInput): AppError {
  if (error instanceof AppError) return error;
  return new AppError(error.code, error.message ? { detail: { message: error.message } } : undefined);
}

function detailOf(error: AppError): string {
  const detail =
    error.detail && Object.keys(error.detail).length > 0
      ? JSON.stringify(error.detail, null, 2)
      : "";
  return [error.message, detail].filter(Boolean).join("\n");
}

/**
 * One admin failure card, so every admin screen says what failed and offers the
 * same retry and support path. The admin keeps the code and the technical
 * detail; the client-facing words still come from the shared card.
 */
export async function AdminPageFailure({
  error,
  tenantId,
  module = "admin",
}: {
  error: FailureInput;
  tenantId?: string | null;
  module?: string | null;
}) {
  const appError = toAppError(error);
  const failure = await logPageFailure(appError, { tenantId, module });
  return (
    <PageError
      failure={failure}
      showDetail
      code={appError.code}
      detail={detailOf(appError)}
    />
  );
}

/** One failed part of an admin screen, with the rest of the screen still up. */
export async function AdminPanelFailure({
  error,
  tenantId,
  module = "admin",
}: {
  error: FailureInput;
  tenantId?: string | null;
  module?: string | null;
}) {
  const failure = await logPageFailure(toAppError(error), { tenantId, module });
  return <PanelError failure={failure} />;
}
