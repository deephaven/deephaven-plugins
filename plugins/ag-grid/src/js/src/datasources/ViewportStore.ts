import Log from '@deephaven/log';
import {
  isSameRange,
  type RowRange,
  type ServerSideStore,
  type StoreListener,
  type StoreRows,
  type ViewportTableAdapter,
  type ViewportUpdate,
} from './ServerSideStore';

const log = Log.module('@deephaven/js-plugin-ag-grid/ViewportStore');

/**
 * The largest number of rows a single-viewport store requests at once when combining block
 * requests. Blocks further apart than this are loaded one after another.
 */
export const MAX_COMBINED_VIEWPORT_SIZE = 1000;

/**
 * Get the single viewport to stream the given ranges with. A table with one viewport can't stream
 * distant ranges, such as a pinned row far from the rows in view, so only the largest range is streamed
 * when the ranges are too far apart.
 * @param ranges Ranges in ascending order
 * @returns The range to set the viewport to, or null if there are no ranges
 */
export function getViewportRange(ranges: RowRange[]): RowRange | null {
  if (ranges.length === 0) {
    return null;
  }
  const { first } = ranges[0];
  const { last } = ranges[ranges.length - 1];
  if (last - first + 1 <= MAX_COMBINED_VIEWPORT_SIZE) {
    return { first, last };
  }
  return ranges.reduce((largest, range) =>
    range.last - range.first > largest.last - largest.first ? range : largest
  );
}

type PendingRequest = {
  startRow: number;
  endRow: number;
  resolve: (rows: StoreRows) => void;
  reject: (reason: Error) => void;
};

/**
 * Store backed by a table that only supports one viewport and no snapshots, such as a TreeTable or a
 * PivotTable. The viewport covers the blocks being loaded, or the rows in view when no blocks are loading.
 */
export class ViewportStore implements ServerSideStore {
  private pending: PendingRequest[] = [];

  private subscribedRange: RowRange | null = null;

  private viewport: RowRange | null = null;

  private lastUpdate: ViewportUpdate | null = null;

  private readonly removeUpdateListener: () => void;

  private isClosed = false;

  constructor(
    private readonly adapter: ViewportTableAdapter,
    private readonly listener: StoreListener
  ) {
    this.handleUpdate = this.handleUpdate.bind(this);
    this.removeUpdateListener = adapter.addUpdateListener(this.handleUpdate);
  }

  getRows(startRow: number, endRow: number): Promise<StoreRows> {
    if (this.isClosed) {
      return Promise.reject(new Error('Store is closed'));
    }
    const rows = this.getCachedRows(startRow, endRow);
    if (rows != null) {
      return Promise.resolve(rows);
    }
    return new Promise((resolve, reject) => {
      this.pending.push({ startRow, endRow, resolve, reject });
      this.updateViewport();
    });
  }

  setSubscribedRanges(ranges: RowRange[]): void {
    this.subscribedRange = getViewportRange(ranges);
    this.updateViewport();
  }

  /**
   * Get the requested rows from the last update if it covers them.
   * The viewport streams every change, so the last update is current.
   */
  private getCachedRows(startRow: number, endRow: number): StoreRows | null {
    if (this.lastUpdate == null) {
      return null;
    }
    const { offset, rows, rowCount } = this.lastUpdate;
    const lastRow = Math.min(endRow, rowCount) - 1;
    if (lastRow < startRow) {
      return { rowData: [], rowCount };
    }
    if (startRow < offset || lastRow > offset + rows.length - 1) {
      return null;
    }
    return {
      rowData: rows.slice(startRow - offset, lastRow - offset + 1),
      rowCount,
    };
  }

  private getNextViewport(): RowRange | null {
    if (this.pending.length === 0) {
      // Keep the last viewport while nothing is in view, so size changes are still received
      return this.subscribedRange ?? this.viewport;
    }
    const { startRow, endRow } = this.pending[0];
    let first = startRow;
    let last = endRow - 1;
    for (let i = 1; i < this.pending.length; i += 1) {
      const request = this.pending[i];
      const newFirst = Math.min(first, request.startRow);
      const newLast = Math.max(last, request.endRow - 1);
      if (newLast - newFirst + 1 <= MAX_COMBINED_VIEWPORT_SIZE) {
        first = newFirst;
        last = newLast;
      }
    }
    return { first, last };
  }

  private updateViewport(): void {
    if (this.isClosed) {
      return;
    }
    const viewport = this.getNextViewport();
    if (viewport == null || isSameRange(viewport, this.viewport)) {
      return;
    }
    log.debug2('Setting viewport', viewport);
    this.viewport = viewport;
    this.adapter.setViewport(viewport);
  }

  private handleUpdate(update: ViewportUpdate): void {
    if (this.isClosed) {
      return;
    }
    this.lastUpdate = update;

    const stillPending: PendingRequest[] = [];
    this.pending.forEach(request => {
      const rows = this.getCachedRows(request.startRow, request.endRow);
      if (rows != null) {
        request.resolve(rows);
      } else {
        stillPending.push(request);
      }
    });
    const resolvedAny = stillPending.length !== this.pending.length;
    this.pending = stillPending;

    this.listener.onSizeChanged(update.rowCount);
    this.listener.onData(update.offset, update.rows);

    if (resolvedAny) {
      this.updateViewport();
    }
  }

  close(): void {
    if (this.isClosed) {
      return;
    }
    this.isClosed = true;
    this.removeUpdateListener();
    this.pending.forEach(request => request.reject(new Error('Store closed')));
    this.pending = [];
  }
}

export default ViewportStore;
