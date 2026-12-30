import type { dh as DhType } from '@deephaven/jsapi-types';
import { type SingleRowData } from '../utils/AgGridTableUtils';

export type RowRange = { first: number; last: number };

export type StoreRows = {
  rowData: SingleRowData[];
  rowCount: number;
};

export type StoreListener = {
  /** Called with rows streamed for the store, starting at position `offset` */
  onData: (offset: number, rows: SingleRowData[]) => void;
  /** Called when the number of rows in the store changes */
  onSizeChanged: (size: number) => void;
};

/**
 * Backs one AG Grid Server-Side Row Model store (the root, or the children of one group) with
 * Deephaven data.
 */
export interface ServerSideStore {
  /** Load the rows in [startRow, endRow) */
  getRows: (startRow: number, endRow: number) => Promise<StoreRows>;

  /**
   * Set the ranges of rows in view to stream updates for, in ascending order.
   * An empty array stops streaming.
   */
  setSubscribedRanges: (ranges: RowRange[]) => void;

  close: () => void;
}

/** A table that supports snapshots of arbitrary rows and viewport subscriptions */
export type SnapshotTable = Pick<
  DhType.Table,
  | 'columns'
  | 'size'
  | 'createSnapshot'
  | 'createViewportSubscription'
  | 'addEventListener'
  | 'close'
>;

export type RowFactory = (
  row: DhType.Row,
  columns: DhType.Column[],
  position: number
) => SingleRowData;

export function isSameRange(a: RowRange | null, b: RowRange | null): boolean {
  return a?.first === b?.first && a?.last === b?.last;
}

export function isSameRanges(a: RowRange[], b: RowRange[]): boolean {
  return (
    a.length === b.length && a.every((range, i) => isSameRange(range, b[i]))
  );
}

/**
 * Get the ascending ranges covering the given positions.
 * @param positions Positions to cover, in any order
 * @param maxGap Positions with at most this many rows between them share a range
 * @returns The ranges covering the positions
 */
export function getRanges(positions: number[], maxGap: number): RowRange[] {
  const ranges: RowRange[] = [];
  [...positions]
    .sort((a, b) => a - b)
    .forEach(position => {
      const last = ranges[ranges.length - 1];
      if (last != null && position - last.last - 1 <= maxGap) {
        last.last = Math.max(last.last, position);
      } else {
        ranges.push({ first: position, last: position });
      }
    });
  return ranges;
}

/** The data from one update of a single-viewport table */
export type ViewportUpdate = {
  offset: number;
  rows: SingleRowData[];
  rowCount: number;
};

/** Adapts a table that only supports a single viewport, such as a TreeTable or a PivotTable */
export interface ViewportTableAdapter {
  setViewport: (range: RowRange) => void;

  /** Listen for updates, returns a function to remove the listener */
  addUpdateListener: (listener: (update: ViewportUpdate) => void) => () => void;
}
