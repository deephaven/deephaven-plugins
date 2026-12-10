import {
  type CellClassParams,
  type CellStyle,
  type DataTypeDefinition,
} from 'ag-grid-community';
import { type Formatter, TableUtils } from '@deephaven/jsapi-utils';
import { AgGridCellColors } from './AgGridColors';

export class AgGridFormatter {
  private formatter: Formatter;

  constructor(formatter: Formatter) {
    this.formatter = formatter;
  }

  /**
   * Format a value of a column.
   * @param value Value to format
   * @param columnType Normalized type of the column
   * @param columnName Name of the column
   * @returns The formatted value
   */
  private formatValue(
    value: unknown,
    columnType: string,
    columnName?: string
  ): string {
    // Group rows of null values have a blank key, as AG Grid can't group by null
    if (value === '') {
      return '';
    }
    return this.formatter.getFormattedString(value, columnType, columnName);
  }

  // Override pre-defined AG Grid data types/create new ones to match Deephaven types
  cellDataTypeDefinitions: { [cellDataType: string]: DataTypeDefinition } = {
    [TableUtils.dataType.BOOLEAN]: {
      extendsDataType: 'boolean',
      baseDataType: 'boolean',
      valueFormatter: params =>
        this.formatValue(
          params.value,
          TableUtils.dataType.BOOLEAN,
          params.colDef.field
        ),
    },
    [TableUtils.dataType.CHAR]: {
      extendsDataType: 'text',
      baseDataType: 'text',
      valueFormatter: params =>
        this.formatValue(
          params.value,
          TableUtils.dataType.CHAR,
          params.colDef.field
        ),
    },
    [TableUtils.dataType.DATETIME]: {
      extendsDataType: 'dateString',
      baseDataType: 'dateString',
      valueFormatter: params =>
        this.formatValue(
          params.value,
          TableUtils.dataType.DATETIME,
          params.colDef.field
        ),
    },
    [TableUtils.dataType.DECIMAL]: {
      extendsDataType: 'number',
      baseDataType: 'number',
      valueFormatter: params =>
        this.formatValue(
          params.value,
          TableUtils.dataType.DECIMAL,
          params.colDef.field
        ),
    },
    [TableUtils.dataType.INT]: {
      extendsDataType: 'number',
      baseDataType: 'number',
      valueFormatter: params =>
        this.formatValue(
          params.value,
          TableUtils.dataType.INT,
          params.colDef.field
        ),
    },
    [TableUtils.dataType.STRING]: {
      extendsDataType: 'text',
      baseDataType: 'text',
      valueFormatter: params =>
        this.formatValue(
          params.value,
          TableUtils.dataType.STRING,
          params.colDef.field
        ),
    },
    [TableUtils.dataType.UNKNOWN]: {
      extendsDataType: 'text',
      baseDataType: 'text',
      valueFormatter: params =>
        this.formatValue(
          params.value,
          TableUtils.dataType.UNKNOWN,
          params.colDef.field
        ),
    },
  };

  static styleForNumberCell(params: CellClassParams): CellStyle {
    if ((params.value as number) > 0) {
      return {
        textAlign: 'right',
        color: AgGridCellColors.numberPositive,
      };
    }
    if ((params.value as number) < 0) {
      return {
        textAlign: 'right',
        color: AgGridCellColors.numberNegative,
      };
    }
    return { textAlign: 'right', color: AgGridCellColors.numberZero };
  }

  static styleForDateCell(params: CellClassParams): CellStyle {
    return { textAlign: 'center', color: AgGridCellColors.date };
  }
}

export default AgGridFormatter;
