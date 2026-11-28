/**
 * An in-process sliding window counter. It resets on a redeploy and is not
 * shared between instances, so it is a burst guard, not a security control.
 */
export function createRateLimiter(limit: number, windowMs: number): (key: string) => boolean {
  const hits = new Map<string, number[]>();

  return (key) => {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
    recent.push(now);
    hits.set(key, recent);
    return recent.length > limit;
  };
}
