import type { dh as DhType } from '@deephaven/jsapi-types';

/**
 * Key of a row group whose value is null, as AG Grid can't group by null. It displays as blank, but
 * isn't equal to an empty string group, even with the loose equality AG Grid finds groups with.
 */
export const NULL_GROUP_KEY = Object.freeze({
  valueOf: (): string => '\u0000deephaven-null-group',
  toString: (): string => '',
});

/**
 * A long aggregate on a group row. AG Grid only formats numeric aggregates on group rows that are
 * numbers, or objects with a `value` it passes to the formatter. Long values are wrapped, and
 * converting them to numbers would lose precision, so they're wrapped again.
 */
export class LongAggregateValue {
  constructor(readonly value: DhType.LongWrapper) {}

  /** Approximate number, for comparisons such as styling by sign */
  valueOf(): number {
    return this.value.asNumber();
  }

  toString(): string {
    return this.value.toString();
  }
}
