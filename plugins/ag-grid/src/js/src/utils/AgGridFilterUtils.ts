import type { dh as DhType } from '@deephaven/jsapi-types';
import {
  type AdvancedFilterModel,
  type ColumnAdvancedFilterModel,
  type DateFilterModel,
  type FilterModel,
  type GridApi,
  type ICombinedSimpleModel,
  type ISimpleFilterModel,
  type NumberFilterModel,
  type TextFilterModel,
} from 'ag-grid-community';
import { TableUtils } from '@deephaven/jsapi-utils';
import { isLongWrapper } from './AgGridTableUtils';

// These are the currently supported filters, which are a subset of the inbuilt
// AG Grid filters specified on the description for FilterModel
type SupportedSimpleFilterModel =
  | TextFilterModel
  | NumberFilterModel
  | DateFilterModel;

// Boolean columns also use the text filter, but the incoming type prop isn't typed on {type: ISimpleFilterModelType}
// https://www.ag-grid.com/javascript-data-grid/cell-data-types/#boolean
// https://www.ag-grid.com/javascript-data-grid/filter-text/#reference-TextFilterModel-type
type ExtendedTextFilterModelType = TextFilterModel['type'] | 'true' | 'false';

export class AgGridFilterUtils {
  /**
   * Compares two arrays to see if they contain the same filter conditions in any order.
   * @param a A FilterCondition array to compare
   * @param b Another FilterCondition array to compare
   * @returns True if the both arrays contain the same filter conditions, otherwise false.
   */
  static areFiltersEqual(
    a: readonly DhType.FilterCondition[],
    b: readonly DhType.FilterCondition[]
  ): boolean {
    if (a.length !== b.length) return false;
    // Might be a better way than using .toString() here
    const filters = new Set(a.map(f => f.toString()));
    return b.every(f => filters.has(f.toString()));
  }

  /**
   * Parses the given filter model into Deephaven filter conditions.
   * @param dh Deephaven API instance
   * @param table Table to filter
   * @param filterModel Filter model to parse
   * @returns The equivalent Deephaven filter conditions
   * @deprecated Use `getFilterFromGridApi` instead, which respects column
   * filter params such as `caseSensitive`. This method always filters
   * case-sensitively.
   */
  static parseFilterModel(
    dh: typeof DhType,
    table: DhType.Table | DhType.TreeTable,
    filterModel: FilterModel | AdvancedFilterModel | null
  ): DhType.FilterCondition[] {
    // Preserves the original behavior of always filtering case-sensitively
    return this.parseFilterModelInternal(dh, table, filterModel, () => true);
  }

  /**
   * Gets the Deephaven filter conditions for the current filter model set on
   * the given GridApi, respecting column filter params such as
   * `caseSensitive`. AG Grid text filters are case-insensitive unless the
   * column's filterParams specify otherwise.
   * @param dh Deephaven API instance
   * @param table Table to filter
   * @param gridApi GridApi to get the filter model and column definitions from
   * @returns The equivalent Deephaven filter conditions
   */
  static getFilterFromGridApi(
    dh: typeof DhType,
    table: DhType.Table | DhType.TreeTable,
    gridApi: GridApi
  ): DhType.FilterCondition[] {
    // The Viewport Row Model this is used with does not support the Advanced Filter
    return this.getFilterFromModel(
      dh,
      table,
      gridApi.getFilterModel(),
      gridApi
    );
  }

  /**
   * Gets the Deephaven filter conditions for the given filter model, such as the
   * one in a Server-Side Row Model request, respecting the column filter params
   * from the GridApi such as `caseSensitive`. The model is an AdvancedFilterModel
   * when the grid has `enableAdvancedFilter` set.
   * @param dh Deephaven API instance
   * @param table Table to filter
   * @param filterModel Filter model to parse
   * @param gridApi GridApi to get the column definitions from
   * @returns The equivalent Deephaven filter conditions
   */
  static getFilterFromModel(
    dh: typeof DhType,
    table: DhType.Table | DhType.TreeTable,
    filterModel: FilterModel | AdvancedFilterModel | null,
    gridApi: GridApi
  ): DhType.FilterCondition[] {
    return this.parseFilterModelInternal(
      dh,
      table,
      filterModel,
      colId => gridApi.getColumnDef(colId)?.filterParams?.caseSensitive === true
    );
  }

  /**
   * Gets a filter condition matching rows where the column equals a group value
   * read from the table.
   * @param dh Deephaven API instance
   * @param column Column to filter
   * @param value Value of the column, as returned by the Deephaven API
   * @returns The filter condition
   * @throws If values of the column's type can't be filtered by, such as LocalDate and LocalTime
   */
  static getGroupValueFilter(
    dh: typeof DhType,
    column: DhType.Column,
    value: unknown
  ): DhType.FilterCondition {
    if (value == null) {
      return column.filter().isNull();
    }
    const filter = column.filter();
    if (TableUtils.isCharType(column.type)) {
      // The API returns chars as their char code, and the server only reads a one-character string as a char
      return filter.eq(
        dh.FilterValue.ofString(
          typeof value === 'number' ? String.fromCharCode(value) : String(value)
        )
      );
    }
    switch (typeof value) {
      case 'string':
        return filter.eq(dh.FilterValue.ofString(value));
      case 'boolean':
        return filter.eq(dh.FilterValue.ofBoolean(value));
      case 'number':
        return filter.eq(dh.FilterValue.ofNumber(value));
      default:
        // Long and date-time values are wrapped in a LongWrapper. Other objects, such as LocalDate and
        // LocalTime wrappers, have no filter value the server can compare them with.
        if (!isLongWrapper(value)) {
          throw new Error(
            `Cannot filter column ${column.name} of type ${column.type} by value`
          );
        }
        return filter.eq(dh.FilterValue.ofNumber(value));
    }
  }

  private static parseFilterModelInternal(
    dh: typeof DhType,
    table: DhType.Table | DhType.TreeTable,
    filterModel: FilterModel | AdvancedFilterModel | null,
    isCaseSensitive: (colId: string) => boolean
  ): DhType.FilterCondition[] {
    if (filterModel == null) {
      return [];
    }

    if (this.isAdvancedFilterModel(filterModel)) {
      return [
        this.parseAdvancedFilterModel(dh, table, filterModel, isCaseSensitive),
      ];
    }

    return Object.entries(filterModel).map(([colId, model]) => {
      const column = table.findColumn(colId);
      const caseSensitive = isCaseSensitive(colId);

      if (this.isCombinedSimpleModel(model, this.isSimpleFilterModel)) {
        return model.conditions
          .map(m => {
            if (this.isSupportedSimpleFilterModel(m)) {
              return this.parseSimpleFilter(dh, column, m, caseSensitive);
            }
            throw new Error(`Filter model ${m} is not supported`);
          })
          .reduce((prev, curr) => {
            if (model.operator === 'OR') {
              return prev.or(curr);
            }
            if (model.operator === 'AND') {
              return prev.and(curr);
            }
            throw new Error(
              `Unknown operator ${model.operator} for column ${colId}`
            );
          });
      }

      if (
        this.isSimpleFilterModel(model) &&
        this.isSupportedSimpleFilterModel(model)
      ) {
        return this.parseSimpleFilter(dh, column, model, caseSensitive);
      }
      throw new Error(`Filter model ${model} is not supported`);
    });
  }

  /**
   * Checks if a filter model is an AdvancedFilterModel, rather than a FilterModel mapping column IDs to their filters.
   * @param model Filter model to check
   * @returns True if the model is an AdvancedFilterModel
   */
  static isAdvancedFilterModel(
    model: FilterModel | AdvancedFilterModel
  ): model is AdvancedFilterModel {
    // A FilterModel's values are objects, even for a column named `filterType`
    return typeof model.filterType === 'string';
  }

  private static parseAdvancedFilterModel(
    dh: typeof DhType,
    table: DhType.Table | DhType.TreeTable,
    model: AdvancedFilterModel,
    isCaseSensitive: (colId: string) => boolean
  ): DhType.FilterCondition {
    if (model.filterType !== 'join') {
      return this.parseAdvancedColumnFilter(
        dh,
        table.findColumn(model.colId),
        model,
        isCaseSensitive(model.colId)
      );
    }

    if (model.conditions.length === 0) {
      throw new Error('Advanced filter join has no conditions');
    }
    return model.conditions
      .map(condition =>
        this.parseAdvancedFilterModel(dh, table, condition, isCaseSensitive)
      )
      .reduce((prev, curr) => {
        if (model.type === 'OR') {
          return prev.or(curr);
        }
        if (model.type === 'AND') {
          return prev.and(curr);
        }
        throw new Error(`Unknown advanced filter join type ${model.type}`);
      });
  }

  private static parseAdvancedColumnFilter(
    dh: typeof DhType,
    column: DhType.Column,
    model: ColumnAdvancedFilterModel,
    caseSensitive: boolean
  ): DhType.FilterCondition {
    switch (model.filterType) {
      case 'text':
      case 'object': {
        const textModel: TextFilterModel = {
          filterType: 'text',
          type: model.type,
          filter: model.filter,
        };
        // Char columns have the text data type, but the server can't apply string filters to them
        return TableUtils.isCharType(column.type)
          ? this.parseCharTextFilter(dh, column, textModel, caseSensitive)
          : this.parseTextFilter(dh, column, textModel, caseSensitive);
      }
      case 'number':
        return this.parseNumberFilter(dh, column, {
          filterType: 'number',
          type: model.type,
          filter: model.filter,
          filterTo: model.filterTo,
        });
      case 'date':
      case 'dateString':
      case 'dateTime':
      case 'dateTimeString':
        return this.parseDateFilter(dh, column, {
          filterType: 'date',
          type: model.type,
          dateFrom: model.filter,
          dateTo: model.filterTo,
        });
      case 'boolean':
        switch (model.type) {
          case 'true':
            return column.filter().isTrue();
          case 'false':
            return column.filter().isFalse();
          case 'blank':
            return column.filter().isNull();
          case 'notBlank':
            return column.filter().isNull().not();
          default:
            throw new Error(`Unimplemented filter operation ${model.type}`);
        }
      default:
        throw new Error(
          `Advanced filter type ${model.filterType} is not supported`
        );
    }
  }

  static isCombinedSimpleModel<M extends ISimpleFilterModel>(
    model: unknown,
    isSimpleFilterModel: (obj: unknown) => obj is M
  ): model is ICombinedSimpleModel<M> {
    if (typeof model !== 'object' || model === null) return false;
    const m = model as {
      operator?: unknown;
      conditions?: unknown;
      filterType?: unknown;
    };

    const hasValidOperator = typeof m.operator === 'string';
    const hasValidFilterType =
      m.filterType === undefined || typeof m.filterType === 'string';
    const hasValidConditions =
      Array.isArray(m.conditions) && m.conditions.every(isSimpleFilterModel);

    return hasValidOperator && hasValidConditions && hasValidFilterType;
  }

  static isSimpleFilterModel(model: unknown): model is ISimpleFilterModel {
    if (typeof model !== 'object' || model === null) return false;
    const m = model as { type?: unknown; filterType?: unknown };

    const hasValidFilterType =
      m.filterType === undefined || typeof m.filterType === 'string';
    const hasValidType =
      m.type === undefined || m.type === null || typeof m.type === 'string';

    return hasValidType && hasValidFilterType;
  }

  static isSupportedSimpleFilterModel(
    model: ISimpleFilterModel
  ): model is SupportedSimpleFilterModel {
    return (
      model.filterType != null &&
      ['text', 'number', 'date'].includes(model.filterType)
    );
  }

  private static parseSimpleFilter(
    dh: typeof DhType,
    column: DhType.Column,
    model: SupportedSimpleFilterModel,
    caseSensitive = false
  ): DhType.FilterCondition {
    switch (model.filterType) {
      case 'text':
        return this.parseTextFilter(dh, column, model, caseSensitive);
      case 'number':
        return this.parseNumberFilter(dh, column, model);
      case 'date':
        return this.parseDateFilter(dh, column, model);
      default:
        throw new Error(`Unimplemented simple filter type ${model.filterType}`);
    }
  }

  private static parseTextFilter(
    dh: typeof DhType,
    column: DhType.Column,
    model: TextFilterModel,
    caseSensitive = false
  ): DhType.FilterCondition {
    const filterText = model.filter ?? '';
    const filterValue = dh.FilterValue.ofString(filterText);

    switch (model.type as ExtendedTextFilterModelType) {
      case 'equals':
        return caseSensitive
          ? column.filter().eq(filterValue)
          : column.filter().eqIgnoreCase(filterValue);
      case 'notEqual':
        return caseSensitive
          ? column.filter().notEq(filterValue)
          : column.filter().notEqIgnoreCase(filterValue);
      case 'contains':
        return caseSensitive
          ? column.filter().contains(filterValue)
          : column.filter().containsIgnoreCase(filterValue);
      case 'notContains':
        return column
          .filter()
          .isNull()
          .or(
            (caseSensitive
              ? column.filter().contains(filterValue)
              : column.filter().containsIgnoreCase(filterValue)
            ).not()
          );
      case 'startsWith':
        return column
          .filter()
          .isNull()
          .not()
          .and(
            caseSensitive
              ? column.filter().invoke('startsWith', filterValue)
              : column
                  .filter()
                  .matchesIgnoreCase(
                    dh.FilterValue.ofString(`(?s)^\\Q${filterText}\\E.*`)
                  )
          );
      case 'endsWith':
        return column
          .filter()
          .isNull()
          .not()
          .and(
            caseSensitive
              ? column.filter().invoke('endsWith', filterValue)
              : column
                  .filter()
                  .matchesIgnoreCase(
                    dh.FilterValue.ofString(`(?s).*\\Q${filterText}\\E$`)
                  )
          );
      // filterValue becomes ofString('') for blank/notBlank filters
      case 'blank':
        return column.filter().isNull().or(column.filter().eq(filterValue));
      case 'notBlank':
        return column
          .filter()
          .isNull()
          .not()
          .and(column.filter().notEq(filterValue));
      case 'true':
        return column.filter().isTrue();
      case 'false':
        return column.filter().isFalse();
      default:
        throw new Error(`Unimplemented filter operation ${model.type}`);
    }
  }

  /**
   * Parse a text filter on a char column. A char is a single character, so a text predicate either
   * compares the char with a single character, or matches every or no non-null char.
   */
  private static parseCharTextFilter(
    dh: typeof DhType,
    column: DhType.Column,
    model: TextFilterModel,
    caseSensitive = false
  ): DhType.FilterCondition {
    const filterText = model.filter ?? '';
    const isNull = () => column.filter().isNull();
    const matchesNone = () => isNull().and(isNull().not());
    const eqChar = (): DhType.FilterCondition => {
      if (filterText.length !== 1) {
        return matchesNone();
      }
      const lower = filterText.toLowerCase();
      const upper = filterText.toUpperCase();
      if (
        caseSensitive ||
        lower === upper ||
        lower.length !== 1 ||
        upper.length !== 1
      ) {
        return column.filter().eq(dh.FilterValue.ofString(filterText));
      }
      return column
        .filter()
        .eq(dh.FilterValue.ofString(lower))
        .or(column.filter().eq(dh.FilterValue.ofString(upper)));
    };
    // Every string contains, starts and ends with the empty string
    const containsChar = () =>
      filterText.length === 0 ? isNull().not() : eqChar();

    switch (model.type) {
      case 'equals':
        return eqChar();
      case 'notEqual':
        return eqChar().not();
      case 'contains':
      case 'startsWith':
      case 'endsWith':
        return containsChar();
      case 'notContains':
        return isNull().or(containsChar().not());
      case 'blank':
        return isNull();
      case 'notBlank':
        return isNull().not();
      default:
        throw new Error(`Unimplemented filter operation ${model.type}`);
    }
  }

  private static parseNumberFilter(
    dh: typeof DhType,
    column: DhType.Column,
    model: NumberFilterModel
  ): DhType.FilterCondition {
    switch (model.type) {
      case 'blank':
        return column.filter().isNull();
      case 'notBlank':
        return column.filter().isNull().not();
    }

    if (model.filter == null) {
      throw new Error('Model does not have a filter value');
    }

    const filterValue =
      column.type === TableUtils.dataType.CHAR
        ? dh.FilterValue.ofString(String.fromCharCode(model.filter))
        : dh.FilterValue.ofNumber(model.filter);

    switch (model.type) {
      case 'equals':
        return column.filter().eq(filterValue);
      case 'notEqual':
        return column.filter().notEq(filterValue);
      case 'greaterThan':
        return column.filter().greaterThan(filterValue);
      case 'lessThan':
        return column.filter().lessThan(filterValue);
      case 'greaterThanOrEqual':
        return column.filter().greaterThanOrEqualTo(filterValue);
      case 'lessThanOrEqual':
        return column.filter().lessThanOrEqualTo(filterValue);
      case 'inRange': {
        if (model.filterTo == null) {
          throw new Error('Model does not have a filterTo value');
        }
        const filterValueTo =
          column.type === TableUtils.dataType.CHAR
            ? dh.FilterValue.ofString(String.fromCharCode(model.filterTo))
            : dh.FilterValue.ofNumber(model.filterTo);
        return column
          .filter()
          .greaterThan(filterValue)
          .and(column.filter().lessThan(filterValueTo));
      }
      default:
        throw new Error(`Unimplemented filter operation ${model.type}`);
    }
  }

  private static parseDateFilter(
    dh: typeof DhType,
    column: DhType.Column,
    model: DateFilterModel
  ): DhType.FilterCondition {
    switch (model.type) {
      case 'blank':
        return column.filter().isNull();
      case 'notBlank':
        return column.filter().isNull().not();
    }

    if (model.dateFrom == null) {
      throw new Error('Model does not have a dateFrom value');
    }

    const filterValue = dh.FilterValue.ofNumber(
      dh.DateWrapper.ofJsDate(new Date(model.dateFrom))
    );

    switch (model.type) {
      case 'equals':
        return column.filter().eq(filterValue);
      case 'notEqual':
        return column.filter().notEq(filterValue);
      case 'lessThan':
        return column.filter().lessThan(filterValue);
      case 'greaterThan':
        return column.filter().greaterThan(filterValue);
      case 'lessThanOrEqual':
        return column.filter().lessThanOrEqualTo(filterValue);
      case 'greaterThanOrEqual':
        return column.filter().greaterThanOrEqualTo(filterValue);
      case 'inRange': {
        if (model.dateTo == null) {
          throw new Error('Model does not have a dateTo value');
        }
        const filterValueTo = dh.FilterValue.ofNumber(
          dh.DateWrapper.ofJsDate(new Date(model.dateTo))
        );
        return column
          .filter()
          .greaterThan(filterValue)
          .and(column.filter().lessThan(filterValueTo));
      }
      default:
        throw new Error(`Unimplemented filter operation ${model.type}`);
    }
  }
}

export default AgGridFilterUtils;
