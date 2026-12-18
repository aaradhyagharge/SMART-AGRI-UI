import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePolledResource } from './usePolledResource';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('usePolledResource', () => {
  it('loads data, keeps it as stale when a refresh fails, and recovers', async () => {
    vi.useFakeTimers();
    const second = deferred<string>();
    const fetcher = vi
      .fn<(signal: AbortSignal) => Promise<string>>()
      .mockResolvedValueOnce('first')
      .mockImplementationOnce(() => second.promise)
      .mockResolvedValueOnce('recovered');

    const { result } = renderHook(() =>
      usePolledResource('key', (signal) => fetcher(signal), { intervalMs: 5000 }),
    );

    expect(result.current.isLoading).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await flush();

    expect(result.current.data).toBe('first');
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isStale).toBe(false);
    expect(result.current.lastUpdatedAt).toEqual(expect.any(Number));

    // Interval tick starts a background refresh.
    await advance(5000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result.current.isRefreshing).toBe(true);
    expect(result.current.data).toBe('first');

    // A second tick while the request is still pending must not overlap.
    await advance(5000);
    expect(fetcher).toHaveBeenCalledTimes(2);

    await act(async () => {
      second.reject(new Error('backend down'));
      await second.promise.catch(() => undefined);
      await Promise.resolve();
    });

    expect(result.current.data).toBe('first');
    expect(result.current.isStale).toBe(true);
    expect(result.current.error).toMatchObject({ kind: 'network' });
    expect(result.current.isRefreshing).toBe(false);

    // Next tick succeeds and clears the stale flag.
    await advance(5000);
    expect(fetcher).toHaveBeenCalledTimes(3);
    await flush();
    expect(result.current.data).toBe('recovered');
    expect(result.current.error).toBeNull();
    expect(result.current.isStale).toBe(false);
  });

  it('aborts an in-flight request on unmount', async () => {
    vi.useFakeTimers();
    const pending = deferred<string>();
    const signals: AbortSignal[] = [];
    const fetcher = vi.fn((signal: AbortSignal) => {
      signals.push(signal);
      return pending.promise;
    });

    const { unmount } = renderHook(() =>
      usePolledResource('abort-key', (signal) => fetcher(signal), { intervalMs: 5000 }),
    );

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(signals).toHaveLength(1);
    expect(signals[0].aborted).toBe(false);

    unmount();
    expect(signals[0].aborted).toBe(true);
    pending.resolve('too late');
    await flush();
  });

  it('resets data when the key changes and refetches', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async (key: string) => `data:${key}`);

    const { result, rerender } = renderHook(
      ({ resourceKey }: { resourceKey: string }) =>
        usePolledResource(resourceKey, () => fetcher(resourceKey), { intervalMs: 5000 }),
      { initialProps: { resourceKey: 'a' } },
    );

    await flush();
    expect(result.current.data).toBe('data:a');

    rerender({ resourceKey: 'b' });
    expect(result.current.data).toBeNull();
    expect(result.current.isLoading).toBe(true);
    await flush();
    expect(result.current.data).toBe('data:b');
    expect(fetcher).toHaveBeenLastCalledWith('b');
  });

  it('does not fetch while disabled and starts when enabled', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async () => 'enabled-data');

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        usePolledResource('toggle', () => fetcher(), { intervalMs: 5000, enabled }),
      { initialProps: { enabled: false } },
    );

    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.data).toBeNull();

    rerender({ enabled: true });
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.current.data).toBe('enabled-data');
  });

  it('refetch triggers an immediate request (used by Retry buttons)', async () => {
    vi.useFakeTimers();
    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('first failure'))
      .mockResolvedValueOnce('ok');

    const { result } = renderHook(() =>
      usePolledResource('retry', () => fetcher(), { intervalMs: 5000 }),
    );
    await flush();
    expect(result.current.error).not.toBeNull();
    expect(result.current.data).toBeNull();

    act(() => {
      result.current.refetch();
    });
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBeNull();
    expect(result.current.data).toBe('ok');
  });
});
