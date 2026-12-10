import { useMemo } from 'react';
import { type PersistentStateFilter } from '@deephaven/dashboard';
import { usePendingContentState } from './PendingContentContext';

/**
 * Applies a persistent state filter only while no content below the closest `PendingContentProvider` is pending.
 * Content that loads on its own saves its state in the same provider as the content around it,
 * and hasn't claimed that state until it loads, so a filter on claims would remove it.
 * @param filter The filter. Memoize it, since a new filter writes the state.
 * @returns The filter to add, or undefined to avoid adding a filter while content is pending.
 */
export function usePendingContentFilter(
  filter: PersistentStateFilter
): PersistentStateFilter | undefined {
  const state = usePendingContentState();
  const hasPending = state?.hasPending ?? false;
  const isPending = state?.isPending;
  return useMemo(
    () =>
      hasPending
        ? undefined
        : // Checked again when writing, as content mounting in the same commit as this filter
          // registers before the filter writes, but after this render
          (key, value, isClaimed) =>
            isPending?.() !== true && filter(key, value, isClaimed),
    [filter, hasPending, isPending]
  );
}

export default usePendingContentFilter;
