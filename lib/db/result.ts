import { AppError, databaseErrorDetail, toAppError } from "@/lib/errors";

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

/**
 * Wrap a Supabase call so every data-access function returns one shape. The
 * error keeps the taxonomy code and the provider or database detail.
 */
export async function query<T>(
  run: () => PromiseLike<{ data: T | null; error: { message: string; details?: string; code?: string; hint?: string } | null }>,
  fallbackCode: Parameters<typeof toAppError>[1] = "CRM_DATA_FAILED",
): Promise<Result<T>> {
  try {
    const { data, error } = await run();
    if (error) {
      return {
        ok: false,
        error: new AppError(fallbackCode, { detail: databaseErrorDetail(error) }),
      };
    }
    return { ok: true, data: data as T };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, fallbackCode) };
  }
}

export function queryPage<T>(
  run: () => PromiseLike<{
    data: T[] | null;
    count: number | null;
    error: { message: string; details?: string; code?: string; hint?: string } | null;
  }>,
): Promise<Result<{ rows: T[]; total: number }>> {
  return query(async () => {
    const { data, count, error } = await run();
    return { data: { rows: data ?? [], total: count ?? 0 }, error };
  });
}

/**
 * A read that must never break the screen it feeds. A failure is logged with
 * the caller's label and reads as null, so the caller keeps its own fallback
 * and the rest of the screen still renders.
 */
export async function readOrNull<T>(
  label: string,
  run: () => PromiseLike<{
    data?: T | null;
    count?: number | null;
    error: { message: string } | null;
  }>,
): Promise<{ data: T | null; count: number | null } | null> {
  try {
    const { data, count, error } = await run();
    if (error) {
      console.error(label, error.message);
      return null;
    }
    return { data: data ?? null, count: count ?? null };
  } catch (cause) {
    console.error(label, cause);
    return null;
  }
}

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function fail(error: AppError): Result<never> {
  return { ok: false, error };
}
