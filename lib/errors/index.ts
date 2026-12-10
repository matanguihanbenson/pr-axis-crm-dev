import { ERROR_CATALOG, type ErrorCode } from "./codes";

export { ERROR_CATALOG, ERROR_CODES, userMessage } from "./codes";
export type { ErrorCode, ErrorDefinition, ErrorSeverity } from "./codes";

export type AppErrorDetail = Record<string, unknown>;

/**
 * One error shape across the app. `code` is always a code from the taxonomy,
 * `detail` carries the provider or database specifics for the admin view.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly detail: AppErrorDetail;
  readonly module: string | null;
  readonly workflow: string | null;

  constructor(
    code: ErrorCode,
    options: {
      detail?: AppErrorDetail;
      module?: string | null;
      workflow?: string | null;
      cause?: unknown;
      /** Overrides the catalog line when the admin needs the specific cause. */
      message?: string;
    } = {},
  ) {
    super(options.message ?? ERROR_CATALOG[code].messageAdmin);
    this.name = "AppError";
    this.code = code;
    this.detail = options.detail ?? {};
    this.module = options.module ?? null;
    this.workflow = options.workflow ?? null;
    if (options.cause !== undefined) this.cause = options.cause;
  }

  get severity() {
    return ERROR_CATALOG[this.code].severity;
  }
}

/** The database or provider error as the admin detail, in one shape. */
export function databaseErrorDetail(error: {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}): AppErrorDetail {
  return {
    thrown: error.message,
    ...(error.code ? { databaseCode: error.code } : {}),
    ...(error.details ? { databaseDetails: error.details } : {}),
    ...(error.hint ? { databaseHint: error.hint } : {}),
  };
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

function databaseViolation(value: unknown, sqlState: string, marker: string): boolean {
  return (
    isAppError(value) &&
    value.detail.databaseCode === sqlState &&
    String(value.detail.thrown ?? "").includes(marker)
  );
}

/**
 * Postgres refused a null on a column that still requires a value (23502).
 * Callers map this to a code that names the migration or the field, so the
 * admin never reads a raw constraint message.
 */
export function isNotNullViolation(value: unknown, column: string): boolean {
  return databaseViolation(value, "23502", `column "${column}"`);
}

/** A unique index rejected the row (23505). */
export function isUniqueViolation(value: unknown, constraint: string): boolean {
  return databaseViolation(value, "23505", constraint);
}

/**
 * The one line an admin screen shows for a failed action: the code, the admin
 * message, and the provider's own words when it gave any, so the screen names
 * the cause and not only the category.
 */
export function describeError(error: AppError): string {
  const extra = [error.detail.reason, error.detail.providerError]
    .filter((value): value is string => typeof value === "string" && value.trim() !== "")
    .join(" ");
  return `${error.code}: ${error.message}${extra ? ` (${extra})` : ""}`;
}

/**
 * A route handler's refusal. The body always names the code and the admin fix,
 * so a request that could not be audited never answers as if it worked.
 */
export function errorResponse(error: AppError, status = 500): Response {
  return new Response(`${error.code}: ${error.message}`, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

/**
 * The six character reference a client can quote. It is the tail of the health
 * event id, which stays in the log, so the admin can find the full row.
 */
export function pageReference(healthEventId: string): string {
  return healthEventId.replace(/-/g, "").slice(-6).toUpperCase();
}

/** Convert anything thrown into an AppError, keeping the code when we have one. */
export function toAppError(value: unknown, fallback: ErrorCode = "CRM_DATA_FAILED"): AppError {
  if (isAppError(value)) return value;
  const message = value instanceof Error ? value.message : String(value);
  return new AppError(fallback, { detail: { thrown: message }, cause: value });
}
