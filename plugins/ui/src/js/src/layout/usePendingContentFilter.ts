import { useMemo } from 'react';
import { type PersistentStateFilter } from '@deephaven/dashboard';
import { type PendingContentTracker } from './PendingContentContext';

/**
 * Applies a persistent state filter only while no content is pending.
 * This prevents the filter from being applied while content is still loading.
 * @param filter The filter. Memoize it, since a new filter writes the state.
 * @param tracker The tracker for the content saved in the provider the filter is added to
 * @returns The filter to add, or undefined while any content is pending.
 *          It changes once the pending content loads, which writes the state with it applied.
 */
export function usePendingContentFilter(
  filter: PersistentStateFilter,
  tracker: PendingContentTracker
): PersistentStateFilter | undefined {
  const { hasPending, isPending } = tracker;
  return useMemo(
    () =>
      hasPending
        ? undefined
        : // Checked again when writing, as content mounting in the same commit as this filter
          // reports it's pending before the filter writes, but after this render
          (key, value, isClaimed) =>
            !isPending() && filter(key, value, isClaimed),
    [filter, hasPending, isPending]
  );
}

export default usePendingContentFilter;
