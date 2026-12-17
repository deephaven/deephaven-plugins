import { isCorePlusDh } from '@deephaven/js-plugin-pivot';
import type { dh as DhType } from '@deephaven/jsapi-types';
import type { dh as CorePlusDhType } from '@deephaven-enterprise/jsapi-coreplus-types';

/**
 * Probe whether the CorePlus PivotService can build pivots on this worker. The
 * modern API creates a service from any server object (here the source table);
 * older CorePlus servers reject that call. Used to gate the Pivot card so it is
 * only offered where a pivot can actually be built. Resolves `false` (never
 * rejects) so callers can gate UI directly; non-CorePlus is always `false`.
 */
export async function probePivotServiceAvailable(
  dh: typeof DhType | typeof CorePlusDhType,
  table: DhType.Table
): Promise<boolean> {
  if (!isCorePlusDh(dh)) {
    return false;
  }
  try {
    await dh.coreplus.pivot.PivotService.getInstance(table);
    return true;
  } catch {
    return false;
  }
}

export default probePivotServiceAvailable;
