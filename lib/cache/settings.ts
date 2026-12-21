import "server-only";

/**
 * Platform settings change rarely and are read on almost every render: the
 * Turnstile keys, plan prices, fees and feature flags. A short in-process cache
 * stops one render from waiting on the same row again, and a save clears it in
 * the instance that handled the save. Another instance sees the change within
 * one TTL, which is why the TTL stays short. Never use this for tenant rows.
 */
export const SETTINGS_CACHE_TTL_MS = 15_000;

type Entry = { value: unknown; expiresAt: number };

const entries = new Map<string, Entry>();
const running = new Map<string, Promise<unknown>>();

export async function cachedSettings<T>(
  key: string,
  load: () => Promise<T>,
  ttlMs: number = SETTINGS_CACHE_TTL_MS,
): Promise<T> {
  const hit = entries.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value as T;

  // Two components on one page asking for the same row share one read.
  const pending = running.get(key);
  if (pending) return pending as Promise<T>;

  const promise = load()
    .then((value) => {
      entries.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      running.delete(key);
    });
  running.set(key, promise);
  return promise;
}

export function forgetCachedSettings(key: string): void {
  entries.delete(key);
}

export function clearSettingsCache(): void {
  entries.clear();
}
