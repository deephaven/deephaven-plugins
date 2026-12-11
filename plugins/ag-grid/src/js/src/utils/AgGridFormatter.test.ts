import {
  type CellClassParams,
  type ValueFormatterParams,
} from 'ag-grid-community';
import { type Formatter, TableUtils } from '@deephaven/jsapi-utils';
import AgGridFormatter from './AgGridFormatter';
import { NULL_GROUP_KEY } from './AgGridGroupValues';
import { AgGridCellColors } from './AgGridColors';

describe('AgGridFormatter', () => {
  describe('styleForNumberCell', () => {
    it.each([[42], [-42], [0]])('should be right aligned', value => {
      const params = { value } as CellClassParams;
      const style = AgGridFormatter.styleForNumberCell(params);
      expect(style.textAlign).toEqual('right');
    });

    it.each([
      [42, AgGridCellColors.numberPositive],
      [-42, AgGridCellColors.numberNegative],
      [0, AgGridCellColors.numberZero],
    ])(
      'should return the correct color depending on sign: %s -> %s',
      (value, expectedColor) => {
        const params = { value } as CellClassParams;
        const style = AgGridFormatter.styleForNumberCell(params);
        expect(style.color).toBe(expectedColor);
      }
    );
  });

  describe('styleForDateCell', () => {
    it('should be center aligned', () => {
      // There is no conditional formatting for dates so value doesn't matter
      const params = { value: '' } as CellClassParams;
      const style = AgGridFormatter.styleForDateCell(params);
      expect(style.textAlign).toEqual('center');
    });

    it('should return correct color for dates', () => {
      const params = { value: '' } as CellClassParams;
      const style = AgGridFormatter.styleForDateCell(params);
      expect(style.color).toBe(AgGridCellColors.date);
    });
  });

  describe('cellDataTypeDefinitions', () => {
    it('formats the key of a null group as blank without the Deephaven formatter', () => {
      const formatter = {
        getFormattedString: jest.fn(() => '1,234'),
      } as unknown as Formatter;
      const { valueFormatter } = new AgGridFormatter(formatter)
        .cellDataTypeDefinitions[TableUtils.dataType.INT];
      const format = (value: unknown) =>
        (valueFormatter as (params: ValueFormatterParams) => string)({
          value,
          colDef: { field: 'N' },
        } as ValueFormatterParams);

      expect(format(NULL_GROUP_KEY)).toBe('');
      expect(formatter.getFormattedString).not.toHaveBeenCalled();
      expect(format(1234)).toBe('1,234');
    });
  });
});
