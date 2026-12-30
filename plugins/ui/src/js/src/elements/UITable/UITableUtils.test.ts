import { GridRange, type GridModel, RangedSelection } from '@deephaven/grid';
import {
  type IrisGridModel,
  type IrisGridType,
  type KeyedGridModel,
  KeyedSelection,
} from '@deephaven/iris-grid';
import { TestUtils } from '@deephaven/test-utils';
import {
  asRangedSelection,
  getAggregationOperation,
  getCellData,
  getSelectionDataMap,
  getUITableQuickFilters,
  getUITableSorts,
  serializeCellValue,
} from './UITableUtils';

/** 2^53 + 1, which a JS number cannot represent exactly. */
const BIG_LONG = '9007199254740993';

/** Stand-in for a JS API LongWrapper, which hides its value in internal fields. */
function makeLongWrapper(value: string) {
  return {
    value_0: { l: 1, m: 0, h: 512 },
    asNumber: () => Number(value),
    valueOf: () => value,
  };
}

describe('serializeCellValue', () => {
  it('converts a JS API wrapper to its exact decimal string', () => {
    expect(serializeCellValue(makeLongWrapper(BIG_LONG))).toBe(BIG_LONG);
  });

  it.each([1, 1.5, 'text', true, null, undefined])(
    'returns %p unchanged',
    value => {
      expect(serializeCellValue(value)).toBe(value);
    }
  );

  it('returns objects that are not wrappers unchanged', () => {
    const value = { valueOf: () => 'not a wrapper' };
    expect(serializeCellValue(value)).toBe(value);
  });
});

describe('getCellData', () => {
  it('sends long values as exact strings with their column type', () => {
    const model = TestUtils.createMockProxy<IrisGridModel>({
      columns: [
        { name: 'L', type: 'long' },
      ] as unknown as IrisGridModel['columns'],
      valueForCell: () => makeLongWrapper(BIG_LONG),
      textForCell: () => '9,007,199,254,740,994',
    });

    expect(getCellData(0, 0, model)).toEqual({
      value: BIG_LONG,
      text: '9,007,199,254,740,994',
      type: 'long',
    });
  });
});

describe('getAggregationOperation', () => {
  it('should return the correct operation regardless of case', () => {
    expect(getAggregationOperation('SUM')).toBe('Sum');
    expect(getAggregationOperation('sum')).toBe('Sum');
    expect(getAggregationOperation('Sum')).toBe('Sum');
    expect(getAggregationOperation('sUM')).toBe('Sum');
    expect(getAggregationOperation('abssum')).toBe('AbsSum');
    expect(getAggregationOperation('abs_sum')).toBe('AbsSum');
    expect(getAggregationOperation('ABS_SUM')).toBe('AbsSum');
    expect(getAggregationOperation('Abs_Sum')).toBe('AbsSum');
    expect(getAggregationOperation('AbsSum')).toBe('AbsSum');
  });

  it('should throw for unknown operations', () => {
    expect(() => getAggregationOperation('foo')).toThrow(
      /Invalid aggregation operation/
    );
  });
});

describe('UITable state callbacks', () => {
  it('converts quick-filter column indices to names', () => {
    expect(
      getUITableQuickFilters(
        [
          [1, { text: '>= 10' }],
          [0, { text: 'CAT' }],
          [3, { text: 'ignored' }],
        ],
        [{ name: 'Sym' }, { name: 'Size' }]
      )
    ).toEqual({ Size: '>= 10', Sym: 'CAT' });
  });

  it('converts sorts to Python-facing mappings', () => {
    expect(
      getUITableSorts([
        { column: 'Size', direction: 'DESC', isAbs: true },
        { column: 'Sym', direction: 'ASC', isAbs: false },
      ])
    ).toEqual([
      { column: 'Size', direction: 'DESC', is_abs: true },
      { column: 'Sym', direction: 'ASC', is_abs: false },
    ]);
  });

  it('converts cleared state to empty callback values', () => {
    expect(getUITableQuickFilters([], [])).toEqual({});
    expect(getUITableSorts([])).toEqual([]);
  });
});

describe('asRangedSelection', () => {
  it('returns the selection for a RangedSelection', () => {
    const getModel = () => TestUtils.createMockProxy<GridModel>();
    const selection = new RangedSelection(
      [new GridRange(null, 0, null, 5)],
      getModel
    );
    expect(asRangedSelection(selection)).toBe(selection);
  });

  it('returns null for a KeyedSelection', () => {
    const getModel = () =>
      TestUtils.createMockProxy<IrisGridModel & KeyedGridModel>();
    expect(asRangedSelection(KeyedSelection.empty(getModel))).toBeNull();
  });
});

describe('getSelectionDataMap', () => {
  const data = [
    ['S0', 0],
    ['S1', 1],
    ['S0', 2],
    ['S1', 3],
    ['S0', 4],
  ];

  function makeModel() {
    return TestUtils.createMockProxy<
      IrisGridModel & KeyedGridModel & { hasExpandableRows?: boolean }
    >({
      columns: [
        { name: 'Sym', type: 'java.lang.String' },
        { name: 'Count', type: 'int' },
      ] as unknown as IrisGridModel['columns'],
      groupedColumns: [],
      rowCount: data.length,
      columnCount: 2,
      selectionKeyColumnIndices: [0],
      hasUniqueSelectionKeys: false,
      isKeyableRow: () => true,
      // Not an expandable model; `isExpandableGridModel` checks this property
      hasExpandableRows: undefined,
      valueForCell: (column: number, row: number) => data[row]?.[column],
      textForCell: (column: number, row: number) => String(data[row]?.[column]),
    });
  }

  // The viewport covers rows 1-3, so rows 0 and 4 are off screen
  const irisGrid = TestUtils.createMockProxy<IrisGridType>({
    state: {
      metrics: { top: 1, bottomViewport: 3 },
    } as unknown as IrisGridType['state'],
    getModelRow: (row: number) => row,
  });

  function makeSelection(
    model: IrisGridModel & KeyedGridModel,
    keys: string[],
    invertedSelection = false
  ): KeyedSelection {
    const selectedKeyValues = new Map(
      keys.map(key => [JSON.stringify([key]), [key]])
    );
    return new KeyedSelection({
      getModel: () => model,
      selectedKeys: new Set(selectedKeyValues.keys()),
      selectedKeyValues,
      invertedSelection,
    });
  }

  function counts(rows: ReturnType<typeof getSelectionDataMap>) {
    return rows.map(row => row.Count.value);
  }

  it('returns the rows in the viewport matching the selected keys', () => {
    const model = makeModel();
    const rows = getSelectionDataMap(
      makeSelection(model, ['S0']),
      model,
      irisGrid,
      ['Count']
    );
    expect(counts(rows)).toEqual([2]);
    expect(rows[0]).toEqual({
      Count: {
        value: 2,
        text: '2',
        type: 'int',
        isGrouped: false,
        isExpandable: false,
      },
    });
  });

  it('returns the rows in the viewport not excluded by an inverted selection', () => {
    const model = makeModel();
    const rows = getSelectionDataMap(
      makeSelection(model, ['S0'], true),
      model,
      irisGrid
    );
    expect(counts(rows)).toEqual([1, 3]);
  });

  it('checks each viewport row once for a keyed selection', () => {
    const model = makeModel();
    const selection = makeSelection(model, ['S2']);
    const isRowSelected = jest.spyOn(selection, 'isRowSelected');
    const isCellSelected = jest.spyOn(selection, 'isCellSelected');

    getSelectionDataMap(selection, model, irisGrid);

    expect(isRowSelected).toHaveBeenCalledTimes(3);
    expect(isCellSelected).not.toHaveBeenCalled();
  });

  it('returns nothing when no keys are selected', () => {
    const model = makeModel();
    expect(
      getSelectionDataMap(makeSelection(model, []), model, irisGrid)
    ).toEqual([]);
  });

  function makeRangedSelection(ranges: GridRange[]): RangedSelection {
    return new RangedSelection(ranges, () =>
      TestUtils.createMockProxy<GridModel>({ columnCount: 2, rowCount: 5 })
    );
  }

  it('returns rows in the viewport with any selected cell for a ranged selection', () => {
    const model = makeModel();
    // A single cell in the last column, plus a range starting off screen
    const selection = makeRangedSelection([
      new GridRange(1, 1, 1, 1),
      new GridRange(null, 3, null, 4),
    ]);
    expect(counts(getSelectionDataMap(selection, model, irisGrid))).toEqual([
      1, 3,
    ]);
  });

  it('returns nothing for a ranged selection outside the viewport', () => {
    const model = makeModel();
    const selection = makeRangedSelection([new GridRange(null, 0, null, 0)]);
    expect(getSelectionDataMap(selection, model, irisGrid)).toEqual([]);
  });
});
