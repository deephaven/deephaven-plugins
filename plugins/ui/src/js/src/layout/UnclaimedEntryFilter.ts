import { type PersistentStateFilter } from '@deephaven/dashboard';

/**
 * A persistent state filter that removes entries no component has claimed, e.g. after a component is renamed or its key changes.
 */
export const unclaimedEntryFilter: PersistentStateFilter = (
  key,
  value,
  isClaimed
) => !isClaimed;

export default unclaimedEntryFilter;
