// Small async-data helper: loading / error / retry / pull-to-refresh in one hook.
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { ApiError, withTimeout } from "../services/api";

export interface AsyncResource<T> {
  data: T | null;
  error: string | null;
  /** First load (or explicit reload) in flight. */
  loading: boolean;
  /** Pull-to-refresh in flight. */
  refreshing: boolean;
  reload: () => Promise<void>;
  refresh: () => Promise<void>;
  setData: Dispatch<SetStateAction<T | null>>;
}

/**
 * @param fetcher reads the latest state via its closure (kept fresh in a ref)
 * @param deps    values that should trigger a fresh load (filters, ids, role, …)
 */
export function useAsyncData<T>(
  fetcher: () => Promise<T>,
  deps: readonly unknown[] = [],
): AsyncResource<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const aliveRef = useRef(true);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const run = useCallback(async (mode: "load" | "refresh"): Promise<void> => {
    if (mode === "load") setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const result = await withTimeout(fetcherRef.current(), 30_000, "The request timed out");
      if (aliveRef.current) setData(result);
    } catch (err) {
      if (aliveRef.current) {
        setError(err instanceof ApiError || err instanceof Error ? err.message : "Something went wrong");
      }
    } finally {
      if (aliveRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const reload = useCallback(() => run("load"), [run]);
  const refresh = useCallback(() => run("refresh"), [run]);

  useEffect(() => {
    aliveRef.current = true;
    void run("load");
    return () => {
      aliveRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, ...deps]);

  return { data, error, loading, refreshing, reload, refresh, setData };
}
