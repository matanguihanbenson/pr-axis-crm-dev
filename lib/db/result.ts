import { AppError, toAppError } from "@/lib/errors";

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

/**
 * Wrap a Supabase call so every data-access function returns one shape. The
 * error keeps the taxonomy code and the provider or database detail.
 */
export async function query<T>(
  run: () => PromiseLike<{ data: T | null; error: { message: string; details?: string; code?: string; hint?: string } | null }>,
  fallbackCode: Parameters<typeof toAppError>[1] = "CRM_WORKFLOW_FAILED",
): Promise<Result<T>> {
  try {
    const { data, error } = await run();
    if (error) {
      return {
        ok: false,
        error: new AppError(fallbackCode, {
          detail: {
            thrown: error.message,
            ...(error.code ? { databaseCode: error.code } : {}),
            ...(error.details ? { databaseDetails: error.details } : {}),
            ...(error.hint ? { databaseHint: error.hint } : {}),
          },
        }),
      };
    }
    return { ok: true, data: data as T };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, fallbackCode) };
  }
}

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function fail(error: AppError): Result<never> {
  return { ok: false, error };
}
