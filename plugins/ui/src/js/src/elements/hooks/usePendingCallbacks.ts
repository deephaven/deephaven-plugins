import { useCallback, useState } from 'react';
import classNames from 'classnames';
import Log from '@deephaven/log';

const log = Log.module('@deephaven/js-plugin-ui/usePendingCallbacks');

export const CALLBACK_PENDING_CLASS_NAME = 'ui-callback-pending';

export const CALLBACK_PENDING_FIELD_CLASS_NAME = 'ui-callback-pending-field';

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

/**
 * Track the server callbacks passed in as props, and add a class name to show a pending state while any are running.
 * @param props Props from the server. Every function prop is a server callback.
 * @param isField Whether the element is a field, so the pending state is shown around the input instead of the label
 * @returns The props with callbacks wrapped and `UNSAFE_className` updated
 */
export function usePendingProps<P extends object>(
  props: P,
  isField = false
): P {
  const { isPending, trackCallback } = usePendingCallbacks();
  const { UNSAFE_className } = props as { UNSAFE_className?: string };

  const trackedProps: Record<string, unknown> = {};
  Object.entries(props).forEach(([key, value]) => {
    trackedProps[key] =
      typeof value === 'function'
        ? trackCallback(value as (...args: unknown[]) => unknown)
        : value;
  });
  trackedProps.UNSAFE_className = classNames(UNSAFE_className, {
    [CALLBACK_PENDING_CLASS_NAME]: isPending,
    [CALLBACK_PENDING_FIELD_CLASS_NAME]: isPending && isField,
  });

  return trackedProps as P;
}

export default usePendingCallbacks;
