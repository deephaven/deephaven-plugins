import type { dh as DhType } from '@deephaven/jsapi-types';
import {
  isSameRange,
  isSameRanges,
  type RowFactory,
  type RowRange,
  type ServerSideStore,
  type SnapshotTable,
  type StoreListener,
  type StoreRows,
} from './ServerSideStore';

/**
 * Store backed by a table that supports snapshots, such as a Table or a TotalsTable.
 * Blocks are loaded with snapshots, and each range of rows in view is streamed with its own viewport
 * subscription.
 */
export class SnapshotStore implements ServerSideStore {
  /** A subscription for each of the subscribed ranges */
  private subscriptions: DhType.TableViewportSubscription[] = [];

  private subscribedRanges: RowRange[] = [];

  private readonly removeSizeListener: () => void;

  private isClosed = false;

  /**
   * @param dh Deephaven API instance
   * @param table Table to load rows from
   * @param ownedTables Tables to close when the store is closed, including `table` if this store owns it
   * @param createRow Converts a Deephaven row into AG Grid row data
   * @param listener Notified when streamed data arrives or the size changes
   */
  constructor(
    private readonly dh: typeof DhType,
    private readonly table: SnapshotTable,
    private readonly ownedTables: { close: () => void }[],
    private readonly createRow: RowFactory,
    private readonly listener: StoreListener
  ) {
    this.removeSizeListener = table.addEventListener(
      dh.Table.EVENT_SIZECHANGED,
      () => {
        this.listener.onSizeChanged(this.table.size);
      }
    );
  }

  async getRows(startRow: number, endRow: number): Promise<StoreRows> {
    const { columns } = this.table;
    // Don't clamp to `table.size`, it can be stale until the first snapshot after a filter resolves.
    // Snapshots past the end of the table return the rows that exist.
    const snapshot = await this.table.createSnapshot({
      rows: { first: startRow, last: endRow - 1 },
      columns,
    });
    const rowData = snapshot.rows.map((row, i) =>
      this.createRow(row, columns, startRow + i)
    );
    return { rowData, rowCount: this.table.size };
  }

  setSubscribedRanges(ranges: RowRange[]): void {
    if (this.isClosed || isSameRanges(ranges, this.subscribedRanges)) {
      return;
    }
    const oldRanges = this.subscribedRanges;
    this.subscribedRanges = ranges;
    this.subscriptions
      .splice(ranges.length)
      .forEach(subscription => subscription.close());

    // Move the existing subscriptions rather than recreating them, so rows still in view keep streaming
    const { columns } = this.table;
    ranges.forEach((range, i) => {
      const subscription = this.subscriptions[i];
      if (subscription == null) {
        this.subscriptions.push(this.createSubscription(range, columns));
      } else if (!isSameRange(range, oldRanges[i])) {
        subscription.update({ rows: range, columns });
      }
    });
  }

  private createSubscription(
    range: RowRange,
    columns: DhType.Column[]
  ): DhType.TableViewportSubscription {
    const subscription = this.table.createViewportSubscription({
      rows: range,
      columns,
    });
    subscription.addEventListener<DhType.ViewportData>(
      this.dh.Table.EVENT_UPDATED,
      event => {
        const { offset, rows } = event.detail;
        this.listener.onData(
          offset,
          rows.map((row, i) => this.createRow(row, columns, offset + i))
        );
      }
    );
    return subscription;
  }

  close(): void {
    if (this.isClosed) {
      return;
    }
    this.isClosed = true;
    this.removeSizeListener();
    this.subscriptions.forEach(subscription => subscription.close());
    this.subscriptions = [];
    this.ownedTables.forEach(table => table.close());
  }
}

export default SnapshotStore;
