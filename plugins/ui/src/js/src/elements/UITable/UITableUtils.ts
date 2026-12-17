import { type StyleProps } from '@react-types/shared';
import type { dh } from '@deephaven/jsapi-types';
import {
  type ColumnName,
  type DehydratedQuickFilter,
  type DehydratedSort,
  AggregationOperation,
  type IrisGridModel,
  type IrisGridType,
  KeyedSelection,
} from '@deephaven/iris-grid';
import {
  isExpandableGridModel,
  type ModelIndex,
  type RangedSelection,
  type Selection,
  type VisibleIndex,
} from '@deephaven/grid';
import { assertNotNull } from '@deephaven/utils';
import {
  ELEMENT_KEY,
  type ElementNode,
  isElementNode,
} from '../utils/ElementUtils';
import { ELEMENT_NAME, type ElementName } from '../model/ElementConstants';
import { type ResolvableUIContextItem } from './UITableContextMenuHandler';
import type UriExportedObject from '../../widget/UriExportedObject';

export type CellData = {
  type: string;
  text: string;
  value: unknown;
};

export type RowDataValue = CellData & {
  isExpandable: boolean;
  isGrouped: boolean;
};

export type ColumnIndex = number;

export type RowDataMap = Record<ColumnName, RowDataValue>;

export type UITableSort = {
  column: ColumnName;
  direction: DehydratedSort['direction'];
  is_abs: boolean;
};

export type ColorGradient = string[];

export type DatabarConfig = {
  type: 'dataBar';
  column?: ColumnName;
  value_column?: ColumnName;
  min?: number | ColumnName;
  max?: number | ColumnName;
  axis?: 'proportional' | 'middle' | 'directional';
  direction?: 'LTR' | 'RTL';
  value_placement?: 'beside' | 'overlap' | 'hide';
  color?:
    | string
    | ColorGradient
    | { positive?: string | ColorGradient; negative?: string | ColorGradient };
  opacity?: number;
  markers?: { value: number | string; color?: string }[];
};

export type ColorStop = [number, string];

export const DATABAR_MIN_SUFFIX = '__DATABAR_Min';
export const DATABAR_MAX_SUFFIX = '__DATABAR_Max';
export const HEATMAP_MIN_SUFFIX = '__HEATMAP_Min';
export const HEATMAP_MAX_SUFFIX = '__HEATMAP_Max';

export type HeatmapConfig = {
  type: 'heatmap';
  min?: number | ColumnName;
  max?: number | ColumnName;
  mid?: number;
  gradient?: string | string[] | ColorStop[];
};

export type FormattingRule = {
  cols?: ColumnName | ColumnName[];
  if_?: string;
  color?: string | HeatmapConfig;
  background_color?: string | HeatmapConfig;
  alignment?: 'left' | 'center' | 'right';
  value?: string;
  mode?: DatabarConfig;
};

type UIAggregation = {
  agg: string;
  cols?: ColumnName | ColumnName[];
  ignore_cols?: ColumnName | ColumnName[];
};

export type UITableProps = StyleProps & {
  table: dh.WidgetExportedObject | UriExportedObject;
  format_?: FormattingRule | FormattingRule[];
  onCellPress?: (data: CellData) => void;
  onCellDoublePress?: (data: CellData) => void;
  onRowPress?: (rowData: RowDataMap) => void;
  onRowDoublePress?: (rowData: RowDataMap) => void;
  onColumnPress?: (columnName: ColumnName) => void;
  onColumnDoublePress?: (columnName: ColumnName) => void;
  onSelectionChange?: (selectedRows: RowDataMap[]) => void;
  onQuickFiltersChange?: (quickFilters: Record<ColumnName, string>) => void;
  onSortsChange?: (sorts: UITableSort[]) => void;
  alwaysFetchColumns?: string | string[] | boolean;
  defaultQuickFilters?: Record<string, string>;
  quickFilters?: Record<string, string>;
  defaultSorts?: DehydratedSort[];
  sorts?: DehydratedSort[];
  isQuickFiltersReadOnly?: boolean;
  isSortsReadOnly?: boolean;
  aggregations?: UIAggregation | UIAggregation[];
  aggregationsPosition?: 'top' | 'bottom';
  showSearch: boolean;
  showQuickFilters: boolean;
  showGroupingColumn: boolean;
  reverse: boolean;
  frontColumns?: string[];
  backColumns?: string[];
  frozenColumns?: string[];
  hiddenColumns?: string[];
  columnGroups?: dh.ColumnGroup[];
  columnDisplayNames?: Record<ColumnName, string>;
  /** Key columns for keyed selection, overriding the table's own key columns. */
  keyColumns?: ColumnName[];
  /** Whether each key in `keyColumns` identifies at most one row. */
  uniqueKeys?: boolean;
  density?: 'compact' | 'regular' | 'spacious';
  contextMenu?: ResolvableUIContextItem | ResolvableUIContextItem[];
  contextHeaderMenu?: ResolvableUIContextItem | ResolvableUIContextItem[];
  [key: string]: unknown; // Needed because StyleProps is an interface which removes the implicit index signature of the type
};

export type UITableNode = Required<
  ElementNode<ElementName['uiTable'], UITableProps>
>;

export function isUITable(obj: unknown): obj is UITableNode {
  return (
    isElementNode(obj) &&
    (obj as UITableNode)[ELEMENT_KEY] === ELEMENT_NAME.uiTable
  );
}

export function getUITableQuickFilters(
  quickFilters: readonly DehydratedQuickFilter[],
  columns: readonly { name: ColumnName }[]
): Record<ColumnName, string> {
  return Object.fromEntries(
    quickFilters.flatMap(([columnIndex, { text }]) => {
      const columnName = columns[columnIndex]?.name;
      return columnName == null ? [] : [[columnName, text]];
    })
  );
}

export function getUITableSorts(
  sorts: readonly DehydratedSort[]
): UITableSort[] {
  return sorts.map(({ column, direction, isAbs }) => ({
    column,
    direction,
    is_abs: isAbs,
  }));
}

/**
 * Structural stand-in for `isRangedSelection`, which cannot be used here because
 * it is an `instanceof` check. The host does not share `@deephaven/grid` with
 * plugins, so this bundle has its own `RangedSelection` class while the selection
 * is constructed from the host's copy, making `instanceof` always false.
 * @param selection The selection to narrow
 * @returns The selection as a RangedSelection, or null if it is not one
 */
export function asRangedSelection(selection: unknown): RangedSelection | null {
  const candidate = selection as Partial<RangedSelection> | null;
  return typeof candidate?.toRanges === 'function'
    ? (candidate as RangedSelection)
    : null;
}

/**
 * Gets the case-sensitive aggregation name for use with the JS API from a case-insensitive name.
 * Also removes undescores when needed.
 * E.g. "sum" -> "Sum" or "COUNT" -> "Count" or "ABS_SUM" -> "AbsSum" or "abssum" -> "AbsSum"
 * @param agg The name of the aggregation operation
 * @returns The case-sensitive aggregation operation enum value
 */
export function getAggregationOperation(agg: string): AggregationOperation {
  const lowerAgg = agg.toLowerCase().replace(/_/g, '');
  const operation = Object.values(AggregationOperation).find(
    op => op.toLowerCase() === lowerAgg
  );

  if (operation == null) {
    throw new Error(
      `Invalid aggregation operation: ${agg}. Valid operations are: ${Object.values(
        AggregationOperation
      ).join(', ')}`
    );
  }

  return operation;
}

/**
 * Shape shared by the JS API numeric wrappers with required methods for serialization
 */
export type NumericWrapper = {
  asNumber: () => number;
  valueOf: () => string;
};

/**
 * Checks if a value is a JS API numeric wrapper, structurally.
 * @param value The value to check
 * @returns True if the value is a numeric wrapper
 */
export function isNumericWrapper(value: unknown): value is NumericWrapper {
  return (
    value != null &&
    typeof value === 'object' &&
    typeof (value as Partial<NumericWrapper>).asNumber === 'function'
  );
}

/**
 * Converts a cell value from the JS API into a value that serializes exactly.
 * `JSON.stringify` would serialize a numeric wrapper as its internal fields, so it is
 * sent as its exact decimal string instead, as a JS number cannot hold every 64-bit
 * value. Instants are epoch nanoseconds.
 * @param value The cell value to convert
 * @returns The decimal string for a numeric wrapper, otherwise the value unchanged
 */
export function serializeCellValue(value: unknown): unknown {
  return isNumericWrapper(value) ? value.valueOf() : value;
}

export function getCellData(
  columnIndex: ModelIndex,
  rowIndex: ModelIndex,
  model: IrisGridModel
): CellData {
  const column = model.columns[columnIndex];
  const { type } = column;
  const value = serializeCellValue(model.valueForCell(columnIndex, rowIndex));
  const text = model.textForCell(columnIndex, rowIndex);
  return {
    value,
    text,
    type,
  };
}

/**
 * Get the data map for the given row
 * @param rowIndex Row to get the data map for
 * @param model The IrisGridModel to get the data from
 * @param columnNames Optional array of column names to filter the data map.
 *                    If not provided, all columns in the viewport will be included.
 * @returns Data map for the row
 */
export function getRowDataMap(
  rowIndex: ModelIndex,
  model: IrisGridModel,
  columnNames?: string[]
): RowDataMap {
  const { columns, groupedColumns } = model;
  const columnNamesSet = new Set(columnNames);
  const dataMap: RowDataMap = {};
  for (let i = 0; i < columns.length; i += 1) {
    const column = columns[i];
    const { name } = column;
    if (columnNames == null || columnNamesSet.has(name)) {
      const isExpandable =
        isExpandableGridModel(model) && model.isRowExpandable(rowIndex);
      const isGrouped = groupedColumns.find(c => c.name === name) != null;
      const cellData = getCellData(i, rowIndex, model);
      // If the cellData.value is undefined, that means we don't have any data for that column (i.e. the column is not visible), don't send it back
      if (cellData.value !== undefined) {
        dataMap[name] = {
          ...cellData,
          isGrouped,
          isExpandable,
        };
      }
    }
  }

  return dataMap;
}

/**
 * Whether any cell in a row is selected.
 * @param selection The grid selection
 * @param row The visible row index
 * @param columnCount The number of columns in the model
 * @returns True if the row has at least one selected cell
 */
function hasSelectedCell(
  selection: Selection,
  row: VisibleIndex,
  columnCount: number
): boolean {
  // Keyed selections are always full rows
  if (selection instanceof KeyedSelection) {
    return selection.isRowSelected(row);
  }
  // For Ranged selections, isRowSelected would miss partial selections and isCellSelected would require checking every column.
  // Instead, check if any range spans the row.
  // If a range includes a row, then at least one cell is selected in that row
  const ranges = asRangedSelection(selection)?.toRanges();
  if (ranges != null) {
    return ranges.some(
      ({ startRow, endRow }) =>
        (startRow == null || startRow <= row) &&
        (endRow == null || endRow >= row)
    );
  }
  // Other selection types: check every column
  for (let column = 0; column < columnCount; column += 1) {
    if (selection.isCellSelected(column, row)) {
      return true;
    }
  }
  return false;
}

/**
 * Get the data for the rows in the viewport that have at least one selected cell.
 * Works for both ranged and keyed selections.
 * @param selection The grid selection
 * @param model The model the selection belongs to
 * @param irisGrid The IrisGrid instance, used for the viewport
 * @param columnNames Optional array of column names to include
 * @returns Data maps for the selected rows in the viewport
 */
export function getSelectionDataMap(
  selection: Selection,
  model: IrisGridModel,
  irisGrid: IrisGridType,
  columnNames?: string[]
): RowDataMap[] {
  if (selection.isEmpty()) {
    return [];
  }
  const { metrics } = irisGrid.state;
  assertNotNull(metrics);
  const { top, bottomViewport } = metrics;
  // bottomViewport extends past the last row when the table is shorter than the viewport
  const bottom = Math.min(bottomViewport, model.rowCount - 1);

  const dataMaps: RowDataMap[] = [];
  for (let row = top; row <= bottom; row += 1) {
    if (hasSelectedCell(selection, row, model.columnCount)) {
      const modelRow = irisGrid.getModelRow(row);
      if (modelRow != null) {
        dataMaps.push(getRowDataMap(modelRow, model, columnNames));
      }
    }
  }
  return dataMaps;
}
