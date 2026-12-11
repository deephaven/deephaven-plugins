import type { dh as DhType } from '@deephaven/jsapi-types';
import type { dh as CorePlusDhType } from '@deephaven-enterprise/jsapi-coreplus-types';
import { TableUtils } from '@deephaven/jsapi-utils';
import {
  type ColumnGroupOpenedEvent,
  type ColumnRowGroupChangedEvent,
  type ColumnValueChangedEvent,
  type FilterChangedEvent,
  type FilterModel,
  type GridApi,
  type IViewportDatasource,
  type IViewportDatasourceParams,
  type SortChangedEvent,
  type SortModelItem,
} from 'ag-grid-community';
import Log from '@deephaven/log';
import { assertNotNull, Pending } from '@deephaven/utils';
import { getAggregatedColumns, getRollupConfig } from '../utils/AgGridAggUtils';
import {
  extractViewportRow,
  isPivotTable,
  isTable,
  isTreeTable,
} from '../utils/AgGridTableUtils';
import { AgGridFilterUtils, AgGridSortUtils, isSortModelItem } from '../utils';
import type { AgGridTableType } from '../types';
import {
  extractSnapshotRows,
  getPivotResultColumns,
  isPivotColumnGroupContext,
  toGroupKeyString,
} from '../utils/AgGridPivotUtils';

const log = Log.module('@deephaven/js-plugin-ag-grid/ViewportDatasource');

/**
 * Class that takes the input table and provides a viewport data source for AG Grid.
 * Also listens for grouping to change from a table to a tree table and vice versa.
 */
export class DeephavenViewportDatasource implements IViewportDatasource {
  /** The current parameters for the viewport datasource */
  private params!: IViewportDatasourceParams;

  /** The GridApi for communicating with AG Grid and notifying of updates */
  private gridApi!: GridApi;

  /** Track the original table passed in */
  private readonly originalTable: AgGridTableType;

  /** Current promises being awaited for operations applied to the table */
  private pending: Pending;

  /** The current viewport being viewed */
  private currentViewport?: {
    firstRow: number;
    lastRow: number;
  };

  /** The viewport subscription of the current table, if it's a Table */
  private viewportSubscription: DhType.TableViewportSubscription | null = null;

  /** Store the column keys from the last snapshot. This way we can tell when we need to update the pivot result columns. */
  private lastSnapshotColumnKeys: string[] = [];

  /** Set on destroy, so queued operations don't subscribe to or create tables afterwards */
  private isDestroyed = false;

  /**
   * Create a Deephaven Viewport Row Model data source that can be used with AG Grid.
   * @param dh Deephaven API instance to use
   * @param table The table to use, either a Table or TreeTable.
   */
  constructor(
    private dh: typeof DhType,
    private table: AgGridTableType
  ) {
    this.handleColumnGroupOpened = this.handleColumnGroupOpened.bind(this);
    this.handleColumnRowGroupChanged =
      this.handleColumnRowGroupChanged.bind(this);
    this.handleColumnValueChanged = this.handleColumnValueChanged.bind(this);
    this.handleFilterChanged = this.handleFilterChanged.bind(this);
    this.handleSortChanged = this.handleSortChanged.bind(this);
    this.handleTableUpdate = this.handleTableUpdate.bind(this);
    this.handleTableDisconnect = this.handleTableDisconnect.bind(this);

    this.originalTable = table;
    this.pending = new Pending();
  }

  init(params: IViewportDatasourceParams): void {
    log.debug('Initializing DeephavenViewportDatasource', params);
    this.params = params;
    this.startTableListening(this.table);
  }

  setViewportRange(firstRow: number, lastRow: number): void {
    log.debug('setViewportRange', firstRow, lastRow);
    this.queueOperation(async () => {
      this.currentViewport = { firstRow, lastRow };
      this.applyViewport(firstRow, lastRow);
    });
  }

  /**
   * Expand or collapse a row in the tree table.
   *
   * @param row Row to expand or collapse
   * @param isExpanded Whether to expand or collapse the row
   */
  setExpanded(row: DhType.TreeRow | number, isExpanded: boolean): void {
    log.debug('setExpanded', row);
    if (isTreeTable(this.table)) {
      this.table.setExpanded(row, isExpanded);
      return;
    }
    if (isPivotTable(this.table)) {
      this.table.setRowExpanded(row as number, isExpanded);
      return;
    }

    throw new Error('Cannot expand/collapse rows in a non-tree table.');
  }

  setColumnExpanded(column: DhType.Column | number, isExpanded: boolean): void {
    log.debug('setColumnExpanded', column);
    if (isPivotTable(this.table)) {
      this.table.setColumnExpanded(column as number, isExpanded);
      return;
    }

    throw new Error('Cannot expand/collapse columns in a non-pivot table.');
  }

  setGridApi(gridApi: GridApi): void {
    if (this.isDestroyed) {
      return;
    }
    this.removeGridListeners();

    this.pending.cancel();
    this.gridApi = gridApi;

    gridApi.addEventListener('columnGroupOpened', this.handleColumnGroupOpened);
    gridApi.addEventListener(
      'columnRowGroupChanged',
      this.handleColumnRowGroupChanged
    );
    gridApi.addEventListener(
      'columnValueChanged',
      this.handleColumnValueChanged
    );
    gridApi.addEventListener('filterChanged', this.handleFilterChanged);
    gridApi.addEventListener('sortChanged', this.handleSortChanged);

    this.queueOperation(async () => {
      await this.updateGridState();
    });
  }

  private removeGridListeners(): void {
    const { gridApi } = this;
    if (gridApi == null) {
      return;
    }
    gridApi.removeEventListener(
      'columnGroupOpened',
      this.handleColumnGroupOpened
    );
    gridApi.removeEventListener(
      'columnRowGroupChanged',
      this.handleColumnRowGroupChanged
    );
    gridApi.removeEventListener(
      'columnValueChanged',
      this.handleColumnValueChanged
    );
    gridApi.removeEventListener('filterChanged', this.handleFilterChanged);
    gridApi.removeEventListener('sortChanged', this.handleSortChanged);
  }

  private startTableListening(table: AgGridTableType) {
    table.addEventListener(this.dh.Table.EVENT_UPDATED, this.handleTableUpdate);
    table.addEventListener(
      this.dh.Table.EVENT_DISCONNECT,
      this.handleTableDisconnect
    );
  }

  private stopTableListening(table: AgGridTableType) {
    table.removeEventListener(
      this.dh.Table.EVENT_UPDATED,
      this.handleTableUpdate
    );
    table.removeEventListener(
      this.dh.Table.EVENT_DISCONNECT,
      this.handleTableDisconnect
    );
  }

  private handleColumnRowGroupChanged(event: ColumnRowGroupChangedEvent): void {
    log.debug('Column row group changed', event);
    this.queueOperation(async () => {
      await this.updateAggregations();
      if (!this.isDestroyed) {
        this.refreshViewport();
      }
    });
  }

  private handleColumnValueChanged(event: ColumnValueChangedEvent): void {
    log.debug('Column value changed', event);
    this.queueOperation(async () => {
      await this.updateAggregations();
      if (!this.isDestroyed) {
        this.refreshViewport();
      }
    });
  }

  private handleFilterChanged(event: FilterChangedEvent): void {
    log.debug('Filter changed', event);
    this.queueOperation(async () => {
      this.applyFilter(this.gridApi.getFilterModel());
      // Reset the cached viewport so refreshViewport() recalculates it.
      // Without this, a stale viewport (e.g. {0, -1} from a zero-row filter)
      // would be reused after clearing the filter, leaving the grid empty.
      this.currentViewport = undefined;
      this.refreshViewport();
    });
  }

  private handleSortChanged(event: SortChangedEvent): void {
    log.debug('Sort changed', event);
    assertNotNull(this.gridApi);
    this.queueOperation(async () => {
      const columnState = this.gridApi.getColumnState();
      const sortModel = columnState.filter(isSortModelItem);
      this.applySort(sortModel);
      this.refreshViewport();
    });
  }

  private handleColumnGroupOpened(event: ColumnGroupOpenedEvent): void {
    log.debug('Column group opened', event);
    if (!isPivotTable(this.table)) {
      throw new Error('Cannot expand/collapse columns in a non-pivot table.');
    }

    const context = event.columnGroup?.getColGroupDef()?.context;
    if (isPivotColumnGroupContext(context)) {
      const isExpanded = event.columnGroup?.isExpanded() ?? true;
      this.table.setColumnExpanded(context.snapshotIndex, isExpanded);
    }
  }

  private handleTableUpdate(
    event: DhType.Event<
      | DhType.ViewportData
      | DhType.TreeViewportData
      | CorePlusDhType.coreplus.pivot.PivotSnapshot
    >
  ): void {
    if (isPivotTable(this.table)) {
      this.handlePivotUpdate(
        event as DhType.Event<CorePlusDhType.coreplus.pivot.PivotSnapshot>
      );
    } else {
      this.handleStandardTableUpdate(
        event as DhType.Event<DhType.ViewportData | DhType.TreeViewportData>
      );
    }
  }

  private handleStandardTableUpdate(
    event: DhType.Event<DhType.ViewportData | DhType.TreeViewportData>
  ): void {
    if (isPivotTable(this.table)) {
      throw new Error('Cannot handle standard table update for pivot table.');
    }

    const newData: Record<number, unknown> = {};

    const { detail: data } = event;
    const { columns, offset } = data;
    for (let r = 0; r < data.rows.length; r += 1) {
      const row = data.rows[r];
      newData[offset + r] = extractViewportRow(row, columns);
    }

    this.params?.setRowData(newData);
    this.params?.setRowCount(this.table.size);
  }

  private handlePivotUpdate(
    event: DhType.Event<CorePlusDhType.coreplus.pivot.PivotSnapshot>
  ): void {
    if (!isPivotTable(this.table)) {
      throw new Error('Cannot handle pivot update for non-pivot table.');
    }

    log.debug2('Pivot update', event);

    const { detail: snapshot } = event;
    const rowData = extractSnapshotRows(snapshot, this.table);
    log.debug2('Pivot row data', rowData);

    this.params?.setRowData(rowData);
    this.params?.setRowCount(snapshot.rows.totalCount + 1); // +1 for totals row

    this.updatePivotColumnsIfNecessary(snapshot);
  }

  private updatePivotColumnsIfNecessary(
    snapshot: CorePlusDhType.coreplus.pivot.PivotSnapshot
  ): void {
    if (!isPivotTable(this.table)) {
      throw new Error('Cannot update pivot columns for non-pivot table.');
    }

    const snapshotColumnKeys: string[] = [];
    for (let c = 0; c < snapshot.columns.count; c += 1) {
      snapshotColumnKeys.push(toGroupKeyString(snapshot.columns.getKeys(c)));
    }
    if (
      this.lastSnapshotColumnKeys.length === snapshotColumnKeys.length &&
      this.lastSnapshotColumnKeys.every(
        (value, index) => value === snapshotColumnKeys[index]
      )
    ) {
      // No change in columns, no need to update
      return;
    }
    this.lastSnapshotColumnKeys = snapshotColumnKeys;

    const pivotResultColumns = getPivotResultColumns(
      snapshot.columns,
      this.table.valueSources
    );

    log.debug2('Updating pivot columns', pivotResultColumns);

    // We track the old pivot result column IDs so we can auto-size any new ones that were added
    const oldIds = new Set(
      this.gridApi.getPivotResultColumns()?.map(c => c.getColId()) ?? []
    );
    this.gridApi.setPivotResultColumns(pivotResultColumns);
    const newIds: string[] = [];
    const pivotColumns = this.gridApi.getPivotResultColumns() ?? [];
    for (let i = 0; i < pivotColumns.length; i += 1) {
      const col = pivotColumns[i];
      if (!oldIds.has(col.getColId())) {
        newIds.push(col.getColId());
      }
    }
    if (newIds.length > 1) {
      this.gridApi.autoSizeColumns(newIds);
    }
  }

  // eslint-disable-next-line class-methods-use-this
  private handleTableDisconnect(): void {
    log.info('Table disconnected.');
  }

  private async queueOperation(operation: () => Promise<void>): Promise<void> {
    const currentOperations = [...this.pending.pending];
    // Cancelling the pending promise doesn't stop the operation chained to it, so check before running
    return this.pending.add(
      Promise.all(currentOperations).then(async () => {
        if (!this.isDestroyed) {
          await operation();
        }
      })
    );
  }

  private applySort(sortModel: SortModelItem[]): void {
    if (isPivotTable(this.table)) {
      throw new Error('Pivot table sort not yet implemented.');
    }
    log.debug('Applying sort model', sortModel);
    this.table.applySort(AgGridSortUtils.parseSortModel(this.table, sortModel));
  }

  private applyFilter(filterModel: FilterModel): void {
    if (isPivotTable(this.table)) {
      throw new Error('Pivot table filter not yet implemented.');
    }
    log.debug('Applying filter', filterModel);
    this.table.applyFilter(
      AgGridFilterUtils.getFilterFromGridApi(this.dh, this.table, this.gridApi)
    );
  }

  private applyViewport(firstRow: number, lastRow: number): void {
    log.debug('Applying viewport', firstRow, lastRow);
    if (isPivotTable(this.table)) {
      const rows = this.dh.RangeSet.ofRange(firstRow, lastRow);
      // TODO: DH-20288: Viewport the pivot columns properly, instead of requesting just the first 1000.
      // AG Grid does not have a good way of identifying which columns are visible, so we request all of them.
      // In theory we could have placeholder columns for each column that isn't visible, but then AG Grid scrolling gets screwy. We'd need to know the width of each column to do that properly, which we can't do unless there's data.
      // So, just request the first 1000 columns for now.
      const columns = this.dh.RangeSet.ofRange(0, 1000);
      this.table.setViewport({
        rows,
        columns,
        sources: this.table.valueSources,
      });
    } else {
      // A Table returns the same subscription for each call, a TreeTable returns nothing
      this.viewportSubscription =
        this.table.setViewport(firstRow, lastRow) ?? null;
    }
  }

  /** Stop the viewport of the current table, which may outlive the datasource */
  private closeViewportSubscription(): void {
    this.viewportSubscription?.close();
    this.viewportSubscription = null;
  }

  private refreshViewport(): void {
    log.debug('Refreshing viewport');
    if (this.currentViewport == null) {
      const defaultViewport = {
        firstRow: Math.max(this.gridApi.getFirstDisplayedRowIndex(), 0),
        lastRow: Math.max(this.gridApi.getLastDisplayedRowIndex(), 0),
      };
      log.debug('Setting default viewport', defaultViewport);
      this.currentViewport = defaultViewport;
    }
    const { firstRow, lastRow } = this.currentViewport;
    this.applyViewport(firstRow, lastRow);
  }

  /**
   * Syncs this data source with the current GridApi state.
   * This includes applying the current filter, sort, and viewport.
   */
  private async updateGridState(): Promise<void> {
    log.debug('Updating grid state');

    if (isTable(this.originalTable)) {
      // Start by updating the aggregations. This may produce a new table which filters may or may not apply to.
      await this.updateAggregations();
      if (this.isDestroyed) {
        return;
      }
    }
    if (!isPivotTable(this.originalTable)) {
      this.updateFilter();
      this.updateSort();
    }
    this.refreshViewport();
  }

  /** Syncs the filter with the GridApi */
  private updateFilter(): void {
    log.debug('Updating filter');
    const filterModel = this.gridApi.getFilterModel();
    this.applyFilter(filterModel);
  }

  /** Syncs the sort with the GridApi */
  private updateSort(): void {
    const columnState = this.gridApi.getColumnState();
    const sortModel = columnState.filter(isSortModelItem);
    this.applySort(sortModel);
  }

  /**
   * Get the current row group columns and aggregations and apply them.
   */
  private async updateAggregations(): Promise<void> {
    assertNotNull(this.gridApi);
    const rowGroupColumns = this.gridApi.getRowGroupColumns();
    const aggregatedColumns = getAggregatedColumns(this.gridApi);
    log.debug('Updating aggregations', rowGroupColumns, aggregatedColumns);

    if (rowGroupColumns.length === 0) {
      log.debug('No row group columns, using original table');
      this.setTable(this.originalTable);
      this.refreshViewport();
      return;
    }

    const rollupConfig = getRollupConfig(
      rowGroupColumns,
      aggregatedColumns,
      this.dh
    );

    if (TableUtils.isTreeTable(this.originalTable)) {
      throw new Error('Cannot apply aggregations to a tree table.');
    }
    if (isPivotTable(this.originalTable)) {
      throw new Error('Cannot apply aggregations to a pivot table.');
    }
    const treeTable = await this.originalTable.rollup(rollupConfig);
    if (this.isDestroyed) {
      treeTable.close();
      return;
    }
    this.setTable(treeTable);
    this.updateFilter();
    this.updateSort();
    this.refreshViewport();
  }

  private setTable(table: AgGridTableType): void {
    log.debug('Setting table', table);
    this.stopTableListening(this.table);
    if (table !== this.table) {
      this.closeViewportSubscription();
    }
    if (this.originalTable !== this.table && table !== this.table) {
      log.debug('Closing table', this.table);
      this.table.close();
    }
    this.table = table;
    this.startTableListening(table);
  }

  /** Close the tables created by the datasource. The table passed in is closed by its owner. */
  destroy(): void {
    log.debug('Destroying DeephavenViewportDatasource');
    this.isDestroyed = true;
    this.removeGridListeners();
    // The table outlives the datasource, so stop listening to it and stop its viewport
    this.stopTableListening(this.table);
    this.closeViewportSubscription();
    if (this.originalTable !== this.table) {
      this.table.close();
    }
  }
}

export default DeephavenViewportDatasource;
