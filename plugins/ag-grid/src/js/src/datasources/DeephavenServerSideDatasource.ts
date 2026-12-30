import type { dh as DhType } from '@deephaven/jsapi-types';
import type { dh as CorePlusDhType } from '@deephaven-enterprise/jsapi-coreplus-types';
import {
  type ColumnGroupOpenedEvent,
  type ColumnVO,
  type GetRowIdParams,
  type GridApi,
  type IRowNode,
  type IServerSideDatasource,
  type IServerSideGetRowsParams,
  type IServerSideGetRowsRequest,
  type RowGroupOpenedEvent,
  type SortModelItem,
  type ViewRow,
  type ViewRowRef,
  type ViewSubscriptionOptions,
  type ViewSubscriptionParams,
  GROUP_AUTO_COLUMN_ID,
} from 'ag-grid-community';
import Log from '@deephaven/log';
import { type AgGridTableType } from '../types';
import { type ExpandableDatasource } from '../renderers/TreeCellRenderer';
import {
  type AggregatedColumn,
  getTotalsTableConfig,
} from '../utils/AgGridAggUtils';
import AgGridFilterUtils from '../utils/AgGridFilterUtils';
import AgGridSortUtils from '../utils/AgGridSortUtils';
import {
  extractViewportRow,
  isLongWrapper,
  isPivotTable,
  isTreeTable,
  type SingleRowData,
} from '../utils/AgGridTableUtils';
import { LongAggregateValue, NULL_GROUP_KEY } from '../utils/AgGridGroupValues';
import {
  extractSnapshotRow,
  extractTotalsRow,
  getPivotResultColumns,
  isPivotColumnGroupContext,
  toGroupKeyString,
  toPivotRowKey,
} from '../utils/AgGridPivotUtils';
import { getTreeColumnDef, TREE_COLUMN_ID } from '../utils/AgGridRenderUtils';
import {
  getRanges,
  type RowRange,
  type ServerSideStore,
  type SnapshotTable,
  type StoreListener,
  type ViewportUpdate,
} from './ServerSideStore';
import SnapshotStore from './SnapshotStore';
import ViewportStore from './ViewportStore';

const log = Log.module('@deephaven/js-plugin-ag-grid/ServerSideDatasource');

/** Key in the row data holding the row ID */
export const ROW_ID_KEY = Symbol('dhRowId');

/** Key in the row data holding the position of the row in its store */
export const ROW_POSITION_KEY = Symbol('dhRowPosition');

/** Key in the row data of a group row holding the value of its group */
export const GROUP_VALUE_KEY = Symbol('dhGroupValue');

/** Key of the pivot totals row, outside the `pivot:` keys of the pivot rows */
const PIVOT_TOTALS_ROW_KEY = 'pivotTotals';

/** Number of rows to load when AG Grid doesn't specify the end row */
const DEFAULT_BLOCK_SIZE = 100;

/**
 * Subscribed rows of a store further apart than this are streamed with separate ranges, so a pinned row
 * far from the rows in view doesn't subscribe every row in between
 */
export const MAX_SUBSCRIBED_RANGE_GAP = 100;

/**
 * Get the row ID for row data loaded by a DeephavenServerSideDatasource.
 * @param params Params from AG Grid
 * @returns The row ID
 */
export function getServerSideRowId(params: GetRowIdParams): string {
  return params.data[ROW_ID_KEY];
}

/**
 * Row IDs are the JSON of the path of row keys from the root to the row. A store's path is the path of
 * the group row it holds the children of, so the store and the parent of a row can be found from IDs.
 * AG Grid's routes can't be used, as they can't hold null group values.
 */
type RowPath = string[];

function toRowId(storePath: RowPath, rowKey: string): string {
  return JSON.stringify([...storePath, rowKey]);
}

function toStoreKey(storePath: RowPath): string {
  return JSON.stringify(storePath);
}

/** Get the key of the store a row belongs to, from the row ID */
function getStoreKeyForRow(rowId: string): string {
  return toStoreKey((JSON.parse(rowId) as RowPath).slice(0, -1));
}

function getStorePath(parentNode: IRowNode): RowPath {
  return parentNode.level < 0 || parentNode.id == null
    ? []
    : (JSON.parse(parentNode.id) as RowPath);
}

/**
 * Rows without a stable identity are keyed by position. The key includes the generation of the store, so
 * a row of a store replaced after a sort or filter never shares an ID with a row of the new store. Keeping
 * the ID would let AG Grid keep the selection on a different record, or apply a queued transaction to it.
 * Within a store, rows added or removed above a row (or a tree node expanded or collapsed above it) still
 * shift its record to another position, so a selection stays at its position, as documented in the README.
 */
function toPositionalRowKey(generation: number, position: number): string {
  return `${generation}:${position}`;
}

function toGroupRowKey(value: unknown): string {
  return value == null ? 'g:null' : `g:v:${String(value)}`;
}

function isPathUnder(path: RowPath, prefix: RowPath): boolean {
  return (
    path.length >= prefix.length && prefix.every((key, i) => path[i] === key)
  );
}

function getColumnId(column: ColumnVO): string {
  return column.field ?? column.id;
}

function hasColumn(table: { columns: DhType.Column[] }, name: string): boolean {
  return table.columns.some(column => column.name === name);
}

type StoreEntry = {
  /** Path of the group row the store holds the children of */
  path: RowPath;
  /** AG Grid's route to the store */
  route: string[];
  stateKey: string;
  /** Unique to this entry, so data from a store that was replaced is ignored */
  generation: number;
  store: Promise<ServerSideStore>;
  /** The row count last passed to AG Grid for this store */
  rowCount?: number;
  /** Updates of transactions queued with AG Grid that haven't run yet */
  pendingUpdates: Set<SingleRowData[]>;
};

/**
 * Datasource for the AG Grid Server-Side Row Model, backed by a Deephaven table.
 *
 * Each store (the root, or the children of an expanded group) loads blocks of rows by position.
 * The rows in view, which AG Grid reports through `viewSubscription`, are streamed from the server and
 * applied with transactions. When the rows in view no longer match the loaded rows, or the number of
 * rows changes, the store is refreshed.
 *
 * - A Table supports sorting, filtering and row grouping. Each group level is a totals table of the
 *   filtered table, grouped by the next group column, and the leaves are the filtered table.
 * - A TreeTable or PivotTable is already grouped by the server, so it is shown as one flat store, with
 *   the tree shown by the tree column.
 */
export class DeephavenServerSideDatasource
  implements IServerSideDatasource, ExpandableDatasource
{
  /** View subscription to pass to AG Grid, to stream updates for the rows in view */
  readonly viewSubscription: ViewSubscriptionOptions;

  private gridApi: GridApi | null = null;

  /** Stores by store key */
  private readonly stores = new Map<string, StoreEntry>();

  /** IDs of the rows subscribed by AG Grid, by store key */
  private readonly subscribedIds = new Map<string, Set<string>>();

  private readonly refreshTimeouts = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();

  /** Column keys of the last pivot snapshot, to know when the pivot result columns need updating */
  private lastPivotColumnKeys: string[] = [];

  private nextGeneration = 1;

  private isDestroyed = false;

  /**
   * @param dh Deephaven API instance to use
   * @param table The table to load data from
   */
  constructor(
    private readonly dh: typeof DhType,
    private readonly table: AgGridTableType
  ) {
    this.handleColumnGroupOpened = this.handleColumnGroupOpened.bind(this);
    this.handleColumnRowGroupChanged =
      this.handleColumnRowGroupChanged.bind(this);
    this.handleColumnValueChanged = this.handleColumnValueChanged.bind(this);
    this.handleRowGroupOpened = this.handleRowGroupOpened.bind(this);

    this.viewSubscription = {
      subscribeRows: this.handleSubscribeRows.bind(this),
      unsubscribeRows: this.handleUnsubscribeRows.bind(this),
    };
  }

  setGridApi(gridApi: GridApi): void {
    if (this.gridApi === gridApi || this.isDestroyed) {
      return;
    }
    this.removeGridListeners();
    this.gridApi = gridApi;
    gridApi.addEventListener('columnGroupOpened', this.handleColumnGroupOpened);
    gridApi.addEventListener('rowGroupOpened', this.handleRowGroupOpened);
    gridApi.addEventListener(
      'columnRowGroupChanged',
      this.handleColumnRowGroupChanged
    );
    gridApi.addEventListener(
      'columnValueChanged',
      this.handleColumnValueChanged
    );
  }

  getRows(params: IServerSideGetRowsParams): void {
    log.debug('getRows', params.request);
    this.setGridApi(params.api);
    const { request, parentNode } = params;
    const startRow = request.startRow ?? 0;
    const endRow = request.endRow ?? startRow + DEFAULT_BLOCK_SIZE;
    const storeKey = toStoreKey(getStorePath(parentNode));

    const entry = this.getStoreEntry(request, parentNode);
    entry.store
      .then(store => store.getRows(startRow, endRow))
      .then(({ rowData, rowCount }) => {
        if (this.stores.get(storeKey) === entry) {
          entry.rowCount = rowCount;
        }
        params.success({ rowData, rowCount });
        setTimeout(() => {
          // Rows kept through a refresh stay subscribed, but may have moved
          this.updateSubscribedRanges(storeKey);
          this.closeOrphanedStores();
        }, 0);
      })
      .catch(e => {
        if (!this.isDestroyed) {
          log.error('Error loading rows', request, e);
        }
        params.fail();
      });
  }

  /**
   * Expand or collapse a row in a tree or pivot table.
   * @param row Position of the row
   * @param isExpanded Whether to expand or collapse the row
   */
  setExpanded(row: number, isExpanded: boolean): void {
    log.debug('setExpanded', row, isExpanded);
    if (isTreeTable(this.table)) {
      this.table.setExpanded(row, isExpanded);
      return;
    }
    if (isPivotTable(this.table)) {
      this.table.setRowExpanded(row, isExpanded);
      return;
    }
    throw new Error('Cannot expand/collapse rows in a non-tree table.');
  }

  setColumnExpanded(column: number, isExpanded: boolean): void {
    log.debug('setColumnExpanded', column, isExpanded);
    if (isPivotTable(this.table)) {
      this.table.setColumnExpanded(column, isExpanded);
      return;
    }
    throw new Error('Cannot expand/collapse columns in a non-pivot table.');
  }

  /** Close the tables created by the datasource. The table passed in is closed by its owner. */
  destroy(): void {
    log.debug('Destroying DeephavenServerSideDatasource');
    this.isDestroyed = true;
    this.refreshTimeouts.forEach(timeout => clearTimeout(timeout));
    this.refreshTimeouts.clear();
    this.closeStores(() => true);
    // The grid may be kept with a new datasource, so stop listening to it
    this.removeGridListeners();
    this.gridApi = null;
  }

  private removeGridListeners(): void {
    if (this.gridApi == null || this.gridApi.isDestroyed()) {
      return;
    }
    this.gridApi.removeEventListener(
      'columnGroupOpened',
      this.handleColumnGroupOpened
    );
    this.gridApi.removeEventListener(
      'rowGroupOpened',
      this.handleRowGroupOpened
    );
    this.gridApi.removeEventListener(
      'columnRowGroupChanged',
      this.handleColumnRowGroupChanged
    );
    this.gridApi.removeEventListener(
      'columnValueChanged',
      this.handleColumnValueChanged
    );
  }

  /**
   * The state the rows of a store depend on, apart from its route.
   * A store is recreated when this changes.
   */
  // eslint-disable-next-line class-methods-use-this
  private getStateKey(request: IServerSideGetRowsRequest): string {
    return JSON.stringify({
      filterModel: request.filterModel,
      sortModel: request.sortModel,
      rowGroupCols: request.rowGroupCols.map(getColumnId),
      valueCols: request.valueCols.map(c => [getColumnId(c), c.aggFunc]),
    });
  }

  private getStoreEntry(
    request: IServerSideGetRowsRequest,
    parentNode: IRowNode
  ): StoreEntry {
    const route = request.groupKeys;
    const path = getStorePath(parentNode);
    const storeKey = toStoreKey(path);
    const stateKey = this.getStateKey(request);
    const existing = this.stores.get(storeKey);
    if (existing != null && existing.stateKey === stateKey) {
      return existing;
    }

    if (path.length === 0) {
      // The root reloads when the filter, sort or grouping changes, which invalidates every store
      this.closeStores(() => true);
    } else {
      this.closeStores(entry => isPathUnder(entry.path, path));
    }

    const generation = this.nextGeneration;
    this.nextGeneration += 1;
    log.debug('Creating store', path, stateKey, generation);
    const listener: StoreListener = {
      onData: (offset, rows) =>
        this.handleStoreData(storeKey, generation, offset, rows),
      onSizeChanged: size =>
        this.handleStoreSizeChanged(storeKey, generation, size),
    };
    const entry: StoreEntry = {
      path,
      route,
      stateKey,
      generation,
      store: this.createStore(request, parentNode, path, generation, listener),
      pendingUpdates: new Set(),
    };
    this.stores.set(storeKey, entry);
    entry.store.catch(() => {
      // Let the next request try again
      if (this.stores.get(storeKey) === entry) {
        this.stores.delete(storeKey);
      }
    });
    return entry;
  }

  private closeStores(shouldClose: (entry: StoreEntry) => boolean): void {
    this.stores.forEach((entry, storeKey) => {
      if (shouldClose(entry)) {
        this.stores.delete(storeKey);
        // AG Grid finds the store of a queued transaction when the transaction runs, which would be the
        // store replacing this one. Empty the queued updates so they don't apply to the new store.
        entry.pendingUpdates.forEach(update => update.splice(0));
        entry.pendingUpdates.clear();
        entry.store.then(store => store.close()).catch(() => undefined);
      }
    });
  }

  /**
   * Close the stores of groups that are no longer in the grid. AG Grid drops a group's store without
   * an event when a refresh removes the group.
   */
  private closeOrphanedStores(): void {
    const { gridApi } = this;
    if (gridApi == null || gridApi.isDestroyed()) {
      return;
    }
    this.closeStores(
      entry =>
        entry.path.length > 0 &&
        gridApi.getRowNode(toStoreKey(entry.path)) == null
    );
  }

  private async createStore(
    request: IServerSideGetRowsRequest,
    parentNode: IRowNode,
    path: RowPath,
    generation: number,
    listener: StoreListener
  ): Promise<ServerSideStore> {
    if (isPivotTable(this.table)) {
      return this.createPivotStore(this.table, request, listener);
    }
    if (isTreeTable(this.table)) {
      return this.createTreeStore(this.table, request, generation, listener);
    }
    return this.createTableStore(
      this.table,
      request,
      parentNode,
      path,
      generation,
      listener
    );
  }

  private async createTableStore(
    table: DhType.Table,
    request: IServerSideGetRowsRequest,
    parentNode: IRowNode,
    path: RowPath,
    generation: number,
    listener: StoreListener
  ): Promise<ServerSideStore> {
    const { dh, gridApi } = this;
    if (gridApi == null) {
      throw new Error('Grid API not set');
    }
    const { filterModel, rowGroupCols, sortModel, valueCols } = request;
    const level = path.length;

    const baseTable = await table.copy();
    const ownedTables: { close: () => void }[] = [baseTable];
    try {
      baseTable.applyFilter([
        ...AgGridFilterUtils.getFilterFromModel(
          dh,
          baseTable,
          filterModel,
          gridApi
        ),
        ...this.getGroupFilters(baseTable, rowGroupCols, parentNode),
      ]);

      if (level < rowGroupCols.length) {
        const groupColumn = getColumnId(rowGroupCols[level]);
        const aggregatedColumns: AggregatedColumn[] = valueCols
          .filter(c => c.aggFunc != null && getColumnId(c) !== groupColumn)
          .map(c => ({ colId: getColumnId(c), aggFunc: c.aggFunc as string }));
        // A totals table needs at least one aggregation
        const groupTable: SnapshotTable & DhType.TotalsTable =
          aggregatedColumns.length > 0
            ? await baseTable.getTotalsTable(
                getTotalsTableConfig(dh, groupColumn, aggregatedColumns)
              )
            : await baseTable.selectDistinct([
                baseTable.findColumn(groupColumn),
              ]);
        ownedTables.push(groupTable);
        groupTable.applySort(
          AgGridSortUtils.parseSortModel(
            groupTable as unknown as DhType.Table,
            this.getSortModelForTable(groupTable, sortModel, groupColumn)
          )
        );
        // First and last keep their values, which may be dates, and AG Grid formats them directly
        const numericAggregates = aggregatedColumns
          .filter(({ aggFunc }) => aggFunc !== 'first' && aggFunc !== 'last')
          .map(({ colId }) => colId);
        return new SnapshotStore(
          dh,
          groupTable,
          ownedTables,
          (row, columns, position) => {
            const data = extractViewportRow(row, columns);
            numericAggregates.forEach(colId => {
              const value = data[colId];
              if (isLongWrapper(value)) {
                data[colId] = new LongAggregateValue(value);
              }
            });
            const groupValue = data[groupColumn];
            data[ROW_ID_KEY] = toRowId(path, toGroupRowKey(groupValue));
            data[ROW_POSITION_KEY] = position;
            data[GROUP_VALUE_KEY] = groupValue;
            if (groupValue == null) {
              data[groupColumn] = NULL_GROUP_KEY;
            }
            return data;
          },
          listener
        );
      }

      baseTable.applySort(
        AgGridSortUtils.parseSortModel(
          baseTable,
          this.getSortModelForTable(baseTable, sortModel)
        )
      );
      return new SnapshotStore(
        dh,
        baseTable,
        ownedTables,
        (row, columns, position) =>
          this.createPositionalRow(path, generation, row, columns, position),
        listener
      );
    } catch (e) {
      ownedTables.forEach(t => t.close());
      throw e;
    }
  }

  private createTreeStore(
    table: DhType.TreeTable,
    request: IServerSideGetRowsRequest,
    generation: number,
    listener: StoreListener
  ): ServerSideStore {
    const { dh, gridApi } = this;
    if (gridApi == null) {
      throw new Error('Grid API not set');
    }
    if (request.rowGroupCols.length > 0) {
      throw new Error('Cannot group the rows of a tree table.');
    }
    table.applyFilter(
      AgGridFilterUtils.getFilterFromModel(
        dh,
        table,
        request.filterModel,
        gridApi
      )
    );
    table.applySort(
      AgGridSortUtils.parseSortModel(
        table,
        this.getSortModelForTable(table, request.sortModel)
      )
    );
    return new ViewportStore(
      {
        setViewport: ({ first, last }: RowRange) =>
          table.setViewport(first, last),
        addUpdateListener: onUpdate =>
          table.addEventListener<DhType.TreeViewportData>(
            dh.Table.EVENT_UPDATED,
            event => {
              const { offset, rows, columns } = event.detail;
              onUpdate({
                offset,
                rowCount: table.size,
                rows: rows.map((row, i) =>
                  this.createPositionalRow(
                    [],
                    generation,
                    row,
                    columns,
                    offset + i
                  )
                ),
              });
            }
          ),
      },
      listener
    );
  }

  private createPivotStore(
    table: CorePlusDhType.coreplus.pivot.PivotTable,
    request: IServerSideGetRowsRequest,
    listener: StoreListener
  ): ServerSideStore {
    const { dh } = this;
    if (
      request.sortModel.length > 0 ||
      Object.keys(request.filterModel ?? {}).length > 0
    ) {
      log.warn('Sorting and filtering pivot tables is not supported yet.');
    }
    return new ViewportStore(
      {
        setViewport: ({ first, last }: RowRange) =>
          table.setViewport({
            rows: dh.RangeSet.ofRange(first, last),
            // TODO: DH-20288: Viewport the pivot columns properly, instead of requesting just the first 1000.
            columns: dh.RangeSet.ofRange(0, 1000),
            sources: table.valueSources,
          }),
        addUpdateListener: onUpdate =>
          table.addEventListener<CorePlusDhType.coreplus.pivot.PivotSnapshot>(
            dh.Table.EVENT_UPDATED,
            event => {
              const snapshot = event.detail;
              this.updatePivotColumnsIfNecessary(table, snapshot);
              onUpdate(this.getPivotUpdate(table, snapshot));
            }
          ),
      },
      listener
    );
  }

  // eslint-disable-next-line class-methods-use-this
  private getPivotUpdate(
    table: CorePlusDhType.coreplus.pivot.PivotTable,
    snapshot: CorePlusDhType.coreplus.pivot.PivotSnapshot
  ): ViewportUpdate {
    const { offset, count, totalCount } = snapshot.rows;
    const rows: SingleRowData[] = [];
    for (let i = 0; i < count; i += 1) {
      const position = offset + i;
      const data = extractSnapshotRow(snapshot, table, position);
      data[ROW_ID_KEY] = toRowId(
        [],
        `pivot:${toPivotRowKey(snapshot.rows, position)}`
      );
      data[ROW_POSITION_KEY] = position;
      rows.push(data);
    }
    // The totals row is the last row, after the pivot rows
    if (offset + count === totalCount) {
      const totals = extractTotalsRow(snapshot, table);
      totals[ROW_ID_KEY] = toRowId([], PIVOT_TOTALS_ROW_KEY);
      totals[ROW_POSITION_KEY] = totalCount;
      rows.push(totals);
    }
    return { offset, rows, rowCount: totalCount + 1 };
  }

  private updatePivotColumnsIfNecessary(
    table: CorePlusDhType.coreplus.pivot.PivotTable,
    snapshot: CorePlusDhType.coreplus.pivot.PivotSnapshot
  ): void {
    const { gridApi } = this;
    if (gridApi == null || gridApi.isDestroyed()) {
      return;
    }
    const snapshotColumnKeys: string[] = [];
    for (let c = 0; c < snapshot.columns.count; c += 1) {
      snapshotColumnKeys.push(toGroupKeyString(snapshot.columns.getKeys(c)));
    }
    if (
      this.lastPivotColumnKeys.length === snapshotColumnKeys.length &&
      this.lastPivotColumnKeys.every(
        (value, index) => value === snapshotColumnKeys[index]
      )
    ) {
      return;
    }
    this.lastPivotColumnKeys = snapshotColumnKeys;

    const oldIds = new Set(
      gridApi.getPivotResultColumns()?.map(c => c.getColId()) ?? []
    );
    // The rows are grouped by the server, so the tree column takes the place of the group column
    gridApi.setPivotResultColumns([
      getTreeColumnDef(table.rowSources.map(source => source.name)),
      ...getPivotResultColumns(snapshot.columns, table.valueSources),
    ]);
    const newIds = (gridApi.getPivotResultColumns() ?? [])
      .map(c => c.getColId())
      .filter(id => !oldIds.has(id) && id !== TREE_COLUMN_ID);
    if (newIds.length > 0) {
      gridApi.autoSizeColumns(newIds);
    }
  }

  // eslint-disable-next-line class-methods-use-this
  private createPositionalRow(
    path: RowPath,
    generation: number,
    row: DhType.Row,
    columns: DhType.Column[],
    position: number
  ): SingleRowData {
    const data = extractViewportRow(row, columns);
    data[ROW_ID_KEY] = toRowId(path, toPositionalRowKey(generation, position));
    data[ROW_POSITION_KEY] = position;
    return data;
  }

  /** Get the filters selecting the rows under the parent node, from the values of its groups */
  private getGroupFilters(
    table: DhType.Table,
    rowGroupCols: ColumnVO[],
    parentNode: IRowNode
  ): DhType.FilterCondition[] {
    const filters: DhType.FilterCondition[] = [];
    let node: IRowNode | null = parentNode;
    while (node != null && node.level >= 0) {
      const groupColumn = rowGroupCols[node.level];
      if (groupColumn != null) {
        const columnId = getColumnId(groupColumn);
        filters.push(
          AgGridFilterUtils.getGroupValueFilter(
            this.dh,
            table.findColumn(columnId),
            node.data?.[GROUP_VALUE_KEY]
          )
        );
      }
      node = node.parent;
    }
    return filters;
  }

  /**
   * Get the sort model items that apply to the given table.
   * @param table Table to sort
   * @param sortModel Sort model from AG Grid
   * @param groupColumn The column the table is grouped by, which a sort on the group column applies to
   * @returns The sort model items for columns in the table
   */
  // eslint-disable-next-line class-methods-use-this
  private getSortModelForTable(
    table: { columns: DhType.Column[] },
    sortModel: SortModelItem[],
    groupColumn?: string
  ): SortModelItem[] {
    return sortModel
      .map(item =>
        item.colId === GROUP_AUTO_COLUMN_ID && groupColumn != null
          ? { ...item, colId: groupColumn }
          : item
      )
      .filter(item => hasColumn(table, item.colId));
  }

  private handleSubscribeRows(
    rows: ViewRow[],
    params: ViewSubscriptionParams
  ): void {
    this.setGridApi(params.api);
    const storeKeys = new Set<string>();
    rows.forEach(row => {
      const storeKey = getStoreKeyForRow(row.id);
      let ids = this.subscribedIds.get(storeKey);
      if (ids == null) {
        ids = new Set();
        this.subscribedIds.set(storeKey, ids);
      }
      ids.add(row.id);
      storeKeys.add(storeKey);
    });
    storeKeys.forEach(storeKey => this.updateSubscribedRanges(storeKey));
  }

  private handleUnsubscribeRows(rows: ViewRowRef[]): void {
    const storeKeys = new Set<string>();
    rows.forEach(row => {
      const storeKey = getStoreKeyForRow(row.id);
      const ids = this.subscribedIds.get(storeKey);
      ids?.delete(row.id);
      if (ids?.size === 0) {
        this.subscribedIds.delete(storeKey);
      }
      storeKeys.add(storeKey);
    });
    storeKeys.forEach(storeKey => this.updateSubscribedRanges(storeKey));
  }

  /** Get the subscribed rows of a store, by position */
  private getSubscribedPositions(storeKey: string): Map<number, string> {
    const positions = new Map<number, string>();
    const { gridApi } = this;
    if (gridApi == null || gridApi.isDestroyed()) {
      return positions;
    }
    this.subscribedIds.get(storeKey)?.forEach(id => {
      const position = gridApi.getRowNode(id)?.data?.[ROW_POSITION_KEY];
      if (position != null) {
        positions.set(position, id);
      }
    });
    return positions;
  }

  private updateSubscribedRanges(storeKey: string): void {
    const entry = this.stores.get(storeKey);
    if (entry == null) {
      return;
    }
    entry.store
      .then(store => {
        if (this.stores.get(storeKey) !== entry) {
          return;
        }
        const positions = [...this.getSubscribedPositions(storeKey).keys()];
        store.setSubscribedRanges(
          getRanges(positions, MAX_SUBSCRIBED_RANGE_GAP)
        );
      })
      .catch(() => undefined);
  }

  /**
   * Apply streamed rows to the rows in view. When a row in view no longer has the same ID as the row
   * streamed at its position, the rows have moved, so the store is refreshed.
   */
  private handleStoreData(
    storeKey: string,
    generation: number,
    offset: number,
    rows: SingleRowData[]
  ): void {
    const { gridApi } = this;
    const entry = this.stores.get(storeKey);
    if (
      gridApi == null ||
      gridApi.isDestroyed() ||
      entry?.generation !== generation
    ) {
      return;
    }
    const subscribedPositions = this.getSubscribedPositions(storeKey);
    const update: SingleRowData[] = [];
    let hasMoved = false;
    rows.forEach((row, i) => {
      const id = subscribedPositions.get(offset + i);
      if (id == null) {
        return;
      }
      if (row[ROW_ID_KEY] === id) {
        update.push(row);
      } else {
        hasMoved = true;
      }
    });
    if (update.length > 0) {
      const { pendingUpdates } = entry;
      pendingUpdates.add(update);
      gridApi.applyServerSideTransactionAsync(
        { route: entry.route, update },
        () => pendingUpdates.delete(update)
      );
    }
    if (hasMoved) {
      this.queueRefresh(storeKey);
    }
  }

  private handleStoreSizeChanged(
    storeKey: string,
    generation: number,
    size: number
  ): void {
    const entry = this.stores.get(storeKey);
    if (
      entry?.generation === generation &&
      entry.rowCount != null &&
      entry.rowCount !== size
    ) {
      log.debug2('Store size changed', entry.route, entry.rowCount, size);
      this.queueRefresh(storeKey);
    }
  }

  /** Reload the loaded rows of a store, keeping the rows whose IDs are unchanged */
  private queueRefresh(storeKey: string): void {
    if (this.refreshTimeouts.has(storeKey)) {
      return;
    }
    this.refreshTimeouts.set(
      storeKey,
      setTimeout(() => {
        this.refreshTimeouts.delete(storeKey);
        const { gridApi } = this;
        const entry = this.stores.get(storeKey);
        if (gridApi == null || gridApi.isDestroyed() || entry == null) {
          return;
        }
        gridApi.refreshServerSide({ route: entry.route, purge: false });
      }, 0)
    );
  }

  /**
   * A group row holds its group value and its aggregates in the same fields, so a column can't be both
   * a row group and a value. Grouping by a value column stops aggregating it.
   */
  private handleColumnRowGroupChanged(): void {
    const { gridApi } = this;
    if (gridApi == null) {
      return;
    }
    const rowGroupIds = new Set(
      gridApi.getRowGroupColumns().map(column => column.getColId())
    );
    const overlapping = gridApi
      .getValueColumns()
      .filter(column => rowGroupIds.has(column.getColId()));
    if (overlapping.length > 0) {
      gridApi.removeValueColumns(overlapping);
    }
  }

  /** Aggregating a row group column stops grouping by it, see `handleColumnRowGroupChanged` */
  private handleColumnValueChanged(): void {
    const { gridApi } = this;
    if (gridApi == null) {
      return;
    }
    const valueIds = new Set(
      gridApi.getValueColumns().map(column => column.getColId())
    );
    const overlapping = gridApi
      .getRowGroupColumns()
      .filter(column => valueIds.has(column.getColId()));
    if (overlapping.length > 0) {
      gridApi.removeRowGroupColumns(overlapping);
    }
  }

  private handleRowGroupOpened(event: RowGroupOpenedEvent): void {
    if (event.expanded) {
      return;
    }
    // Collapsed groups drop their child stores, see `purgeClosedRowNodes`
    const { id } = event.node;
    if (id != null) {
      const path = JSON.parse(id) as RowPath;
      this.closeStores(entry => isPathUnder(entry.path, path));
    }
  }

  private handleColumnGroupOpened(event: ColumnGroupOpenedEvent): void {
    if (!isPivotTable(this.table)) {
      return;
    }
    const context = event.columnGroup?.getColGroupDef()?.context;
    if (isPivotColumnGroupContext(context)) {
      const isExpanded = event.columnGroup?.isExpanded() ?? true;
      this.table.setColumnExpanded(context.snapshotIndex, isExpanded);
    }
  }
}

export default DeephavenServerSideDatasource;
