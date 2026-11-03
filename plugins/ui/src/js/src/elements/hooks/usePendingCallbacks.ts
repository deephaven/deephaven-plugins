import { useCallback, useState } from 'react';
import Log from '@deephaven/log';

const log = Log.module('@deephaven/js-plugin-ui/usePendingCallbacks');

type AnyCallback = (...args: never[]) => unknown;

export type TrackCallback = <A extends unknown[], R>(
  callback?: (...args: A) => R
) => ((...args: A) => R) | undefined;

/**
 * Track whether any promises returned by a set of callbacks are still pending.
 * Server callables return a promise that resolves once the server has run the callback and sent any resulting re-render.
 * @returns `isPending` while any tracked promise is unresolved, and a stable `trackCallback`
 * function that wraps a callback so its returned promise is tracked. Wrapped callbacks are cached,
 * so the same input callback always returns the same wrapped callback.
 */
export function usePendingCallbacks(): {
  isPending: boolean;
  trackCallback: TrackCallback;
} {
  const [pendingCount, setPendingCount] = useState(0);
  const [cache] = useState(() => new WeakMap<AnyCallback, AnyCallback>());

  const trackCallback: TrackCallback = useCallback(
    <A extends unknown[], R>(
      callback?: (...args: A) => R
    ): ((...args: A) => R) | undefined => {
      if (callback == null) {
        return undefined;
      }
      let tracked = cache.get(callback as AnyCallback);
      if (tracked == null) {
        tracked = (...args: A) => {
          const result = callback(...args);
          if (result instanceof Promise) {
            setPendingCount(count => count + 1);
            result
              .catch(e => log.error('Error in callback', e))
              .finally(() => setPendingCount(count => count - 1));
          }
          return result;
        };
        cache.set(callback as AnyCallback, tracked);
      }
      return tracked as (...args: A) => R;
    },
    [cache]
  );

  return { isPending: pendingCount > 0, trackCallback };
}

export default usePendingCallbacks;
