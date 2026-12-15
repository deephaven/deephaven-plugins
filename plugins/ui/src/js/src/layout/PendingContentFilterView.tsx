import {
  type PersistentStateFilter,
  usePersistentStateFilter,
} from '@deephaven/dashboard';
import usePendingContentFilter from './usePendingContentFilter';

/**
 * Adds a filter to the persistent state provider above it, applied only while no content below
 * the closest `PendingContentProvider` is pending. Render it inside both providers.
 * @param props.filter The filter. Memoize it, since a new filter writes the state.
 * @returns null
 */
export function PendingContentFilterView({
  filter,
}: {
  filter: PersistentStateFilter;
}): null {
  usePersistentStateFilter(usePendingContentFilter(filter));
  return null;
}

export default PendingContentFilterView;
