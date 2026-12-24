import { type Column, type ColumnState, type GridApi } from 'ag-grid-community';
import type { dh as DhType } from '@deephaven/jsapi-types';

export type AggregatedColumn = {
  colId: string;
  aggFunc: string;
};

/**
 * Checks if the given ColumnState item is an aggregated column.
 * @param item ColumnState item to check
 * @returns True if the item is an aggregated column, otherwise false.
 */
export function isAggregatedColumn(
  item: ColumnState
): item is AggregatedColumn {
  return item.aggFunc != null && item.colId != null;
}

export function getAggregatedColumns(gridApi: GridApi): AggregatedColumn[] {
  const columnState = gridApi.getColumnState();
  return columnState.filter(isAggregatedColumn);
}

/**
 * Gets the aggregation operation string for the given AG Grid aggregation function.
 * @param dh Deephaven API instance to use
 * @param agGridAggFunc AG Grid aggregation function to convert
 * @returns The corresponding Deephaven aggregation operation string.
 */
export function getAggregationOperation(
  dh: typeof DhType,
  agGridAggFunc: DhType.AggregationOperationType
): string {
  switch (agGridAggFunc) {
    case 'sum':
      return dh.AggregationOperation.SUM;
    case 'avg':
      return dh.AggregationOperation.AVG;
    case 'min':
      return dh.AggregationOperation.MIN;
    case 'max':
      return dh.AggregationOperation.MAX;
    case 'count':
      return dh.AggregationOperation.COUNT;
    case 'first':
      return dh.AggregationOperation.FIRST;
    case 'last':
      return dh.AggregationOperation.LAST;
    default:
      throw new Error(`Unknown aggregation function: ${agGridAggFunc}`);
  }
}

export function getAggregationOperationMap(
  dh: typeof DhType,
  aggregatedColumns: AggregatedColumn[]
): Record<DhType.AggregationOperationType, string[]> {
  const operationMap: Record<DhType.AggregationOperationType, string[]> = {};
  aggregatedColumns.forEach(aggregatedColumn => {
    const aggOperation = getAggregationOperation(dh, aggregatedColumn.aggFunc);
    if (operationMap[aggOperation] == null) {
      operationMap[aggOperation] = [];
    }
    operationMap[aggOperation].push(aggregatedColumn.colId);
  });
  return operationMap;
}

export function getRollupConfig(
  rowGroupColumns: Column[],
  aggColumns: AggregatedColumn[],
  dh: typeof DhType
): DhType.RollupConfig {
  const rollupConfig: DhType.RollupConfig = new dh.RollupConfig();
  rollupConfig.groupingColumns = rowGroupColumns.map(c => c.getId());
  rollupConfig.includeConstituents = true;
  rollupConfig.aggregations = getAggregationOperationMap(dh, aggColumns);

  return rollupConfig;
}

/** AG Grid aggregation functions supported for numeric columns */
export const NUMERIC_AGG_FUNCS = [
  'sum',
  'avg',
  'min',
  'max',
  'count',
  'first',
  'last',
];

/** AG Grid aggregation functions supported for non-numeric columns */
export const NON_NUMERIC_AGG_FUNCS = ['count', 'first', 'last'];

/**
 * Get the config for a totals table that groups by one column and aggregates the value columns.
 * Each column has one aggregation, so the totals table keeps the column names.
 * @param dh Deephaven API instance to use
 * @param groupBy Column to group by
 * @param aggregatedColumns Columns to aggregate
 * @returns The totals table config
 */
export function getTotalsTableConfig(
  dh: typeof DhType,
  groupBy: string,
  aggregatedColumns: AggregatedColumn[]
): DhType.TotalsTableConfig {
  const config = new dh.TotalsTableConfig();
  config.groupBy = [groupBy];
  config.defaultOperation = dh.AggregationOperation.SKIP;
  const operationMap: Record<string, DhType.AggregationOperationType[]> = {};
  aggregatedColumns.forEach(({ colId, aggFunc }) => {
    if (colId !== groupBy) {
      operationMap[colId] = [getAggregationOperation(dh, aggFunc)];
    }
  });
  config.operationMap = operationMap;
  return config;
}
