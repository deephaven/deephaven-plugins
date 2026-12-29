import { useApi } from '@deephaven/jsapi-bootstrap';
import Log from '@deephaven/log';
import {
  createFormatterFromSettings,
  type Settings,
} from '@deephaven/jsapi-utils';
import {
  type ColDef,
  type GridReadyEvent,
  type GridApi,
  type GridSizeChangedEvent,
  type FirstDataRenderedEvent,
  type GetRowIdParams,
} from 'ag-grid-community';
import { AgGridReact, type AgGridReactProps } from 'ag-grid-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AgGridFormatter,
  type AgGridRowModelType,
  getAutoGroupColumnDef,
  getColumnDefs,
  getSideBar,
  getTreeColumnDef,
  isPivotTable,
  isTable,
  isTreeTable,
  toGroupKeyString,
  TREE_COLUMN_ID,
  TREE_NODE_KEY,
  type TreeNode,
} from '../utils';
import {
  DeephavenServerSideDatasource,
  DeephavenViewportDatasource,
  getServerSideRowId,
} from '../datasources';
import { type AgGridTableType, type AgGridWidgetOptions } from '../types';

export type AgGridViewProps = {
  /** Table to be displayed */
  table: AgGridTableType;

  /** Options provided by the server, such as column definition overrides */
  options?: AgGridWidgetOptions;

  /** Settings controlling the formatting of the data */
  settings?: Settings;

  /**
   * Row model to load data with. Defaults to `options.rowModelType`, or `serverSide` if not set.
   * Changing it recreates the grid.
   */
  rowModelType?: AgGridRowModelType;

  /** Other props to pass through to the `AgGridReact` component */
  agGridProps?: AgGridReactProps;
};

const log = Log.module('@deephaven/js-plugin-ag-grid/AgGridView');

/**
 * AgGrid view that uses a Deephaven table as a data source to display in AG Grid, with support for
 * value formatting, sorting, filtering and row grouping.
 * Uses the Server-Side Row Model by default, or the Viewport Row Model.
 */
export function AgGridView({
  table,
  options,
  settings,
  rowModelType: rowModelTypeProp,
  agGridProps,
}: AgGridViewProps): JSX.Element | null {
  const rowModelType =
    rowModelTypeProp ?? options?.rowModelType ?? 'serverSide';
  // AG Grid can't change the row model of an existing grid
  return (
    <AgGridViewInternal
      key={rowModelType}
      table={table}
      options={options}
      settings={settings}
      rowModelType={rowModelType}
      agGridProps={agGridProps}
    />
  );
}

function AgGridViewInternal({
  table,
  options,
  settings,
  rowModelType,
  agGridProps,
}: AgGridViewProps & { rowModelType: AgGridRowModelType }): JSX.Element {
  const dh = useApi();
  const isServerSide = rowModelType === 'serverSide';

  const gridApiRef = useRef<GridApi | null>(null);
  const autoSizedColumnsRef = useRef<Set<string>>(new Set());

  const [isVisible, setIsVisible] = useState(false);
  const [isFirstDataRendered, setIsFirstDataRendered] = useState(false);

  log.debug('AgGridView rendering', table);

  /** Map from Deephaven Table Columns to AG Grid ColDefs */
  const colDefs: ColDef[] = useMemo(() => {
    const columnDefs = getColumnDefs(table, options?.columnDefs, rowModelType);
    if (isServerSide && isTreeTable(table)) {
      // The tree table is already grouped, so show the tree in our own column instead of AG Grid grouping it
      return [
        getTreeColumnDef(table.groupedColumns.map(c => c.name)),
        ...columnDefs,
      ];
    }
    return columnDefs;
  }, [table, options, rowModelType, isServerSide]);

  /** Create the datasource to pass in to AG Grid based on the Deephaven Table */
  const datasource = useMemo(
    () =>
      isServerSide
        ? new DeephavenServerSideDatasource(dh, table)
        : new DeephavenViewportDatasource(dh, table),
    [dh, table, isServerSide]
  );

  const agGridContext = agGridProps?.context;
  const context = useMemo(
    () => ({ ...agGridContext, datasource }),
    [agGridContext, datasource]
  );

  // Create the formatter used to format cell values, currently just a
  // wrapper around jsapi-utils Formatter, but more functionality could be added.
  const formatter = useMemo(
    () => new AgGridFormatter(createFormatterFromSettings(dh, settings)),
    [dh, settings]
  );

  // The Server-Side Row Model uses AG Grid's group column for grouped tables
  const autoGroupColumnDef = useMemo(
    () => (isServerSide ? undefined : getAutoGroupColumnDef(datasource)),
    [datasource, isServerSide]
  );

  const sideBar = useMemo(() => getSideBar(table), [table]);

  // Workaround to auto-size columns based on their contents, as ag-grid ignores virtual columns
  // that are not visible in the viewport
  const autoSizeAllColumns = () => {
    const gridApi = gridApiRef.current;
    if (!gridApi) return;
    const allColumnIds = [
      ...(gridApi.getColumns() ?? []),
      ...(gridApi.getPivotResultColumns() ?? []),
    ]
      .map(c => c.getColId())
      // The tree column has a fixed width, like AG Grid's own group column
      .filter(colId => colId !== TREE_COLUMN_ID);
    // Only auto-size columns that haven't been auto-sized yet
    const columnsToAutoSize = allColumnIds.filter(
      colId => !autoSizedColumnsRef.current.has(colId)
    );

    log.debug2('autoSizeAllColumns resizing', columnsToAutoSize);
    if (columnsToAutoSize.length > 0) {
      gridApi.autoSizeColumns(columnsToAutoSize);
      columnsToAutoSize.forEach(colId =>
        autoSizedColumnsRef.current.add(colId)
      );
    }
    // Remove any columns that are no longer present in the grid from the auto-sized set
    autoSizedColumnsRef.current.forEach(colId => {
      if (!allColumnIds.includes(colId)) {
        autoSizedColumnsRef.current.delete(colId);
      }
    });
  };

  const handleGridReady = useCallback(
    (event: GridReadyEvent) => {
      log.debug('handleGridReady', event);
      datasource.setGridApi(event.api);
      gridApiRef.current = event.api;
    },
    [datasource]
  );

  const handleFirstDataRendered = (event: FirstDataRenderedEvent) => {
    log.debug('handleFirstDataRendered', event);
    setIsFirstDataRendered(true);
  };

  const handleGridSizeChanged = (event: GridSizeChangedEvent) => {
    log.debug('handleGridSizeChanged', event);
    setIsVisible(event.clientHeight > 0 && event.clientWidth > 0);
  };

  useEffect(() => {
    if (isVisible && isFirstDataRendered) {
      autoSizeAllColumns();
    }
  }, [isVisible, isFirstDataRendered]);

  const getRowId = useCallback(
    (params: GetRowIdParams): string => {
      const { data } = params;
      if (data == null) {
        log.error('getRowId called with null data', params);
        throw new Error('getRowId called with null data');
      }

      if (isPivotTable(table)) {
        const groupKeys = [];
        for (let i = 0; i < table.rowSources.length; i += 1) {
          const rowSource = table.rowSources[i];
          if (data[rowSource.name] != null) {
            groupKeys.push(String(data[rowSource.name]));
          }
        }
        return toGroupKeyString(groupKeys);
      }

      const treeNode: TreeNode | undefined = data?.[TREE_NODE_KEY];
      if (treeNode == null) {
        log.error('getRowId called with missing tree node info', params);
        throw new Error('Tree node info missing from row data');
      }
      return `${treeNode.index}`;
    },
    [table]
  );

  const rowModelProps: AgGridReactProps =
    datasource instanceof DeephavenServerSideDatasource
      ? {
          rowModelType: 'serverSide',
          serverSideDatasource: datasource,
          viewSubscription: datasource.viewSubscription,
          getRowId: getServerSideRowId,
          // Child stores are closed on the server when their group collapses
          purgeClosedRowNodes: true,
          // Group levels are sorted too, as they can be sorted by their aggregated values
          serverSideSortAllLevels: true,
        }
      : {
          rowModelType: 'viewport',
          viewportDatasource: datasource,
          // With a regular table, the row IDs are just the row indices, so we don't need to specify getRowId
          getRowId: isTable(table) ? undefined : getRowId,
        };

  return (
    <AgGridReact
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...agGridProps}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...rowModelProps}
      context={context}
      onGridReady={handleGridReady}
      onFirstDataRendered={handleFirstDataRendered}
      onGridSizeChanged={handleGridSizeChanged}
      autoGroupColumnDef={autoGroupColumnDef}
      // AG Grid only shows the pivot result columns set by the datasource in pivot mode.
      // The viewport row model logs error #200 for this, as AG Grid's Pivot module only supports the
      // client-side row model, but the pivot result columns still show.
      pivotMode={isPivotTable(table)}
      columnDefs={colDefs}
      dataTypeDefinitions={formatter.cellDataTypeDefinitions}
      sideBar={sideBar}
    />
  );
}

export default AgGridView;
