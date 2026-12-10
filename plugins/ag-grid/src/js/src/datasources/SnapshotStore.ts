import type { dh as DhType } from '@deephaven/jsapi-types';
import {
  isSameRange,
  type RowFactory,
  type RowRange,
  type ServerSideStore,
  type SnapshotTable,
  type StoreListener,
  type StoreRows,
} from './ServerSideStore';

/**
 * Store backed by a table that supports snapshots, such as a Table or a TotalsTable.
 * Blocks are loaded with snapshots, and the rows in view are streamed with a viewport subscription.
 */
export class SnapshotStore implements ServerSideStore {
  private subscription: DhType.TableViewportSubscription | null = null;

  private subscribedRange: RowRange | null = null;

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

  setSubscribedRange(range: RowRange | null): void {
    if (this.isClosed || isSameRange(range, this.subscribedRange)) {
      return;
    }
    this.subscribedRange = range;
    if (range == null) {
      this.subscription?.close();
      this.subscription = null;
      return;
    }

    const { columns } = this.table;
    if (this.subscription == null) {
      this.subscription = this.table.createViewportSubscription({
        rows: range,
        columns,
      });
      this.subscription.addEventListener<DhType.ViewportData>(
        this.dh.Table.EVENT_UPDATED,
        event => {
          const { offset, rows } = event.detail;
          this.listener.onData(
            offset,
            rows.map((row, i) => this.createRow(row, columns, offset + i))
          );
        }
      );
    } else {
      this.subscription.update({ rows: range, columns });
    }
  }

  close(): void {
    if (this.isClosed) {
      return;
    }
    this.isClosed = true;
    this.removeSizeListener();
    this.subscription?.close();
    this.subscription = null;
    this.ownedTables.forEach(table => table.close());
  }
}

export default SnapshotStore;
