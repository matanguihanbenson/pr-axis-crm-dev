"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CachedResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/**
 * A page-lifetime cache for one view. A visited key shows at once, a new key
 * keeps the old rows visible while it loads, and a background prefetch shares
 * the same in-flight request. Nothing is stored outside the component.
 */
export function useCachedViews<T>({
  initialKey,
  initialData,
  load,
  fallbackError,
}: {
  initialKey: string;
  initialData: T;
  load: (key: string) => Promise<CachedResult<T>>;
  fallbackError: string;
}) {
  const initialRef = useRef({ key: initialKey, data: initialData });
  const cacheRef = useRef(new Map<string, T>([[initialRef.current.key, initialRef.current.data]]));
  const inflightRef = useRef(new Map<string, Promise<CachedResult<T>>>());
  const loadRef = useRef(load);
  loadRef.current = load;
  const fallbackRef = useRef(fallbackError);
  fallbackRef.current = fallbackError;

  const [currentKey, setCurrentKey] = useState(initialKey);
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seqRef = useRef(0);
  const currentKeyRef = useRef(initialKey);
  const dataRef = useRef(initialData);
  dataRef.current = data;
  const lastInitialRef = useRef({ key: initialKey, data: initialData });

  const request = useCallback((key: string): Promise<CachedResult<T>> => {
    const cached = cacheRef.current.get(key);
    if (cached !== undefined) return Promise.resolve({ ok: true, data: cached });
    const pending = inflightRef.current.get(key);
    if (pending) return pending;

    const started = Promise.resolve()
      .then(() => loadRef.current(key))
      .then((result) => {
        if (result.ok) cacheRef.current.set(key, result.data);
        return result;
      })
      .catch((): CachedResult<T> => ({ ok: false, error: fallbackRef.current }))
      .finally(() => {
        inflightRef.current.delete(key);
      });
    inflightRef.current.set(key, started);
    return started;
  }, []);

  const select = useCallback(
    (nextKey: string) => {
      currentKeyRef.current = nextKey;
      setCurrentKey(nextKey);
      setError(null);
      const cached = cacheRef.current.get(nextKey);
      if (cached !== undefined) {
        seqRef.current += 1;
        dataRef.current = cached;
        setData(cached);
        setLoading(false);
        return;
      }

      const ticket = ++seqRef.current;
      setLoading(true);
      void request(nextKey).then((result) => {
        if (seqRef.current !== ticket) return;
        setLoading(false);
        if (result.ok) {
          dataRef.current = result.data;
          setData(result.data);
          setError(null);
        } else {
          setError(result.error);
        }
      });
    },
    [request],
  );

  const prefetch = useCallback(
    (key: string) => {
      if (cacheRef.current.has(key) || inflightRef.current.has(key)) return;
      void request(key);
    },
    [request],
  );

  /**
   * Update every cached view at once and return the undo for a failed write.
   * The currently shown view changes on the same tick, before the server call.
   */
  const update = useCallback((updater: (current: T, key: string) => T) => {
    const previousCache = new Map(cacheRef.current);
    const previousData = dataRef.current;
    const previousKey = currentKeyRef.current;

    const nextCache = new Map<string, T>();
    for (const [key, value] of cacheRef.current) {
      nextCache.set(key, updater(value, key));
    }
    cacheRef.current = nextCache;
    const nextData = updater(previousData, previousKey);
    dataRef.current = nextData;
    setData(nextData);

    return () => {
      cacheRef.current = previousCache;
      dataRef.current = previousData;
      if (currentKeyRef.current === previousKey) setData(previousData);
    };
  }, []);

  useEffect(() => {
    const last = lastInitialRef.current;
    if (last.key === initialKey && last.data === initialData) return;
    lastInitialRef.current = { key: initialKey, data: initialData };
    cacheRef.current = new Map([[initialKey, initialData]]);
    inflightRef.current.clear();
    seqRef.current += 1;
    currentKeyRef.current = initialKey;
    dataRef.current = initialData;
    setCurrentKey(initialKey);
    setData(initialData);
    setLoading(false);
    setError(null);
  }, [initialKey, initialData]);

  const retry = useCallback(() => select(currentKey), [select, currentKey]);

  return { data, currentKey, loading, error, select, prefetch, retry, update };
}
