import { IrisGridMetricCalculator } from '@deephaven/iris-grid';
import { TestUtils } from '@deephaven/test-utils';
import IrisGridPivotMetricCalculator from './IrisGridPivotMetricCalculator';
import type IrisGridPivotModel from './IrisGridPivotModel';
import * as IrisGridPivotModelModule from './IrisGridPivotModel';
import PivotColumnHeaderGroup from './PivotColumnHeaderGroup';
import type {
  IrisGridPivotMetricState,
  PivotGridMetrics,
} from './IrisGridPivotTypes';

const { createMockProxy } = TestUtils;
const { ADVANCED_FILTER_MENU_ANCHOR_WIDTH } = IrisGridMetricCalculator;

const COLUMN_HEADER_HEIGHT = 40;
const FILTER_BAR_HEIGHT = 30;
const COLUMN_HEADER_MAX_DEPTH = 3;

function makeKeyColumnGroup(depth: number): PivotColumnHeaderGroup {
  return new PivotColumnHeaderGroup({
    name: `Source${depth}`,
    children: ['Col0', 'Col1'],
    depth,
    childIndexes: [0, 1],
    isKeyColumnGroup: true,
  });
}

describe('IrisGridPivotMetricCalculator', () => {
  let calculator: IrisGridPivotMetricCalculator;
  let model: IrisGridPivotModel;
  let metrics: PivotGridMetrics;
  let isIrisGridPivotModelSpy: jest.SpyInstance;

  function makeState(isFilterBarShown: boolean): IrisGridPivotMetricState {
    return createMockProxy<IrisGridPivotMetricState>({
      model,
      isFilterBarShown,
      theme: {
        columnHeaderHeight: COLUMN_HEADER_HEIGHT,
        filterBarHeight: FILTER_BAR_HEIGHT,
        columnWidth: 100,
        columnSourceFilterMinWidth: 120,
      } as IrisGridPivotMetricState['theme'],
    });
  }

  beforeEach(() => {
    const keyColumnGroups = new Map([
      [1, makeKeyColumnGroup(1)],
      [2, makeKeyColumnGroup(2)],
    ]);
    model = createMockProxy<IrisGridPivotModel>({
      columnHeaderMaxDepth: COLUMN_HEADER_MAX_DEPTH,
      getColumnHeaderGroup: jest.fn((column: number, depth: number) =>
        keyColumnGroups.get(depth)
      ),
    });
    isIrisGridPivotModelSpy = jest
      .spyOn(IrisGridPivotModelModule, 'isIrisGridPivotModel')
      .mockReturnValue(true);

    metrics = createMockProxy<PivotGridMetrics>({
      gridX: 10,
      gridY: COLUMN_HEADER_HEIGHT * COLUMN_HEADER_MAX_DEPTH + FILTER_BAR_HEIGHT,
      left: 0,
      right: 1,
      visibleColumns: [0, 1],
      allColumnXs: new Map([
        [0, 0],
        [1, 100],
      ]),
      allColumnWidths: new Map([
        [0, 100],
        [1, 100],
      ]),
      columnHeaderHeight: COLUMN_HEADER_HEIGHT,
      columnHeaderMaxDepth: COLUMN_HEADER_MAX_DEPTH,
      columnSourceLabelWidth: 50,
    });

    calculator = new IrisGridPivotMetricCalculator();
  });

  afterEach(() => {
    isIrisGridPivotModelSpy.mockRestore();
  });

  describe('getAdvancedFilterColumns', () => {
    it('prepends the column source indexes to the visible columns', () => {
      expect(
        calculator.getAdvancedFilterColumns(makeState(true), metrics)
      ).toEqual([-1, -2, 0, 1]);
    });

    it('returns only the visible columns for a non-pivot model', () => {
      isIrisGridPivotModelSpy.mockReturnValue(false);

      expect(
        calculator.getAdvancedFilterColumns(makeState(true), metrics)
      ).toEqual([0, 1]);
    });
  });

  describe('getAdvancedFilterMenuCoordinates', () => {
    it('anchors to the right edge of the source filter box when the filter bar is shown', () => {
      const state = makeState(true);
      const filterCoords = calculator.getFilterInputCoordinates(
        -1,
        state,
        metrics
      );
      expect(filterCoords).not.toBeNull();

      expect(
        calculator.getAdvancedFilterMenuCoordinates(-1, state, metrics)
      ).toEqual({
        x:
          filterCoords!.x +
          filterCoords!.width -
          ADVANCED_FILTER_MENU_ANCHOR_WIDTH,
        y: filterCoords!.y,
        width: ADVANCED_FILTER_MENU_ANCHOR_WIDTH,
        height: filterCoords!.height,
      });
    });

    it.each([
      { index: -1, y: COLUMN_HEADER_HEIGHT },
      { index: -2, y: 0 },
    ])(
      'anchors source $index to its key column group header when the filter bar is hidden',
      ({ index, y }) => {
        expect(
          calculator.getAdvancedFilterMenuCoordinates(
            index,
            makeState(false),
            metrics
          )
        ).toEqual({
          x: 10, // gridX + first column x
          y,
          width: 200, // sum of child column widths
          height: COLUMN_HEADER_HEIGHT,
        });
      }
    );

    it('returns null for a source without a key column group', () => {
      expect(
        calculator.getAdvancedFilterMenuCoordinates(
          -3,
          makeState(false),
          metrics
        )
      ).toBeNull();
    });

    it('returns null for a non-pivot model', () => {
      isIrisGridPivotModelSpy.mockReturnValue(false);

      expect(
        calculator.getAdvancedFilterMenuCoordinates(
          -1,
          makeState(true),
          metrics
        )
      ).toBeNull();
    });

    it('delegates regular columns to the base implementation', () => {
      expect(
        calculator.getAdvancedFilterMenuCoordinates(
          1,
          makeState(false),
          metrics
        )
      ).toEqual({
        x: 110, // gridX + column x
        y: 0,
        width: 100,
        height: COLUMN_HEADER_HEIGHT,
      });
    });
  });
});
