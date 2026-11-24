import {
  IrisGridMetricCalculator,
  type IrisGridMetricState,
} from '@deephaven/iris-grid';
import memoize from 'memoize-one';
import {
  GridUtils,
  type BoxCoordinates,
  type GridMetrics,
  type ModelIndex,
  type VisibleIndex,
} from '@deephaven/grid';
import type IrisGridPivotModel from './IrisGridPivotModel';
import { isIrisGridPivotModel } from './IrisGridPivotModel';
import type PivotColumnHeaderGroup from './PivotColumnHeaderGroup';
import { isPivotColumnHeaderGroup } from './PivotColumnHeaderGroup';
import {
  type IrisGridPivotMetricState,
  type IrisGridPivotRenderState,
  type PivotGridMetrics,
} from './IrisGridPivotTypes';
import { getKeyColumnGroups } from './PivotUtils';

/**
 * Get the width of a column that may be not in the viewport,
 * based on the user, calculated, and theme widths.
 * @param column The visible index of the column
 * @param metrics The grid metrics
 * @param themeColumnWidth The default column width from the theme
 * @returns The width of the column
 */
export function getColumnWidth(
  column: VisibleIndex,
  metrics: PivotGridMetrics,
  themeColumnWidth: number
): number {
  const {
    firstColumn,
    allColumnWidths,
    calculatedColumnWidths,
    userColumnWidths,
    treePaddingX,
  } = metrics;

  const modelColumn = GridUtils.getModelIndex(column, metrics.movedColumns);

  // userColumnWidths and allColumnWidths include the treePaddingX on the first column
  // calculatedColumnWidths does not, so we need to account for that here
  // See GridMetricCalculator.calculateColumnWidth for reference
  return (
    userColumnWidths.get(modelColumn) ??
    allColumnWidths.get(column) ??
    (calculatedColumnWidths.has(modelColumn)
      ? (calculatedColumnWidths.get(modelColumn) ?? 0) +
        (column === firstColumn ? treePaddingX : 0)
      : undefined) ??
    themeColumnWidth
  );
}

/**
 * Get the coordinates of a column header group, not clamped to the viewport.
 * @param state The current render state of the IrisGridPivot
 * @param group The PivotColumnHeaderGroup for which to get coordinates
 * @returns The BoxCoordinates for the group, or null if not visible
 */
export function getColumnHeaderCoordinates(
  state: IrisGridPivotRenderState,
  group: PivotColumnHeaderGroup
): BoxCoordinates | null {
  const { metrics, theme } = state;
  const { childIndexes, depth } = group;
  const firstChildIndex = childIndexes[0];
  const lastChildIndex = childIndexes[childIndexes.length - 1];
  if (firstChildIndex == null || lastChildIndex == null) {
    throw new Error('Group has no child columns');
  }
  const { left, right, allColumnXs, allColumnWidths, gridX, gridY } = metrics;
  const {
    filterBarHeight,
    columnHeaderHeight,
    columnWidth: themeColumnWidth,
  } = theme;

  const firstVisible = Math.max(left, firstChildIndex);
  const lastVisible = Math.min(right, lastChildIndex);
  if (firstVisible > lastChildIndex || lastVisible < firstChildIndex) {
    // Group is not visible
    return null;
  }

  // Calculate the left edge by summing widths of all columns before firstVisible
  const firstVisibleX = allColumnXs.get(firstVisible);
  if (firstVisibleX == null) {
    return null;
  }
  let groupX1 = firstVisibleX;
  for (let i = firstChildIndex; i < firstVisible; i += 1) {
    groupX1 -= getColumnWidth(i, metrics, themeColumnWidth);
  }

  const lastColumnX = allColumnXs.get(lastVisible);
  const lastColumnWidth = allColumnWidths.get(lastVisible);
  if (lastColumnX == null || lastColumnWidth == null) {
    return null;
  }

  let groupX2 = lastColumnX + lastColumnWidth;
  for (let i = lastVisible + 1; i <= lastChildIndex; i += 1) {
    groupX2 += getColumnWidth(i, metrics, themeColumnWidth);
  }

  return {
    x1: gridX + groupX1,
    y1: gridY - filterBarHeight - (depth + 1) * columnHeaderHeight,
    x2: gridX + groupX2,
    y2: gridY - filterBarHeight - depth * columnHeaderHeight,
  };
}

/**
 * Type predicate to check if a metric calculator is an IrisGridPivotMetricCalculator
 * @param calculator The metric calculator to check
 * @returns True if the calculator is an IrisGridPivotMetricCalculator
 */
export function isIrisGridPivotMetricCalculator(
  calculator: IrisGridMetricCalculator
): calculator is IrisGridPivotMetricCalculator {
  return calculator instanceof IrisGridPivotMetricCalculator;
}

class IrisGridPivotMetricCalculator extends IrisGridMetricCalculator {
  // Initialize with null to ensure the first check always triggers reset
  private cachedIsFilterBarShown: boolean | null = null;

  private getCachedColumnSourceLabelWidth = memoize(
    (
      keyColumnGroups: PivotColumnHeaderGroup[],
      headerHorizontalPadding: number,
      maxColumnWidth: number,
      state: IrisGridPivotMetricState
    ): number => {
      let result = 0;
      keyColumnGroups.forEach(group => {
        const sourceIndex = -group.depth;
        const width = this.getColumnHeaderGroupWidth(
          sourceIndex,
          0,
          state,
          maxColumnWidth
        );
        result = Math.max(result, width + headerHorizontalPadding);
      });
      return result;
    }
  );

  /**
   * Resets column width caches if filter bar visibility has changed
   * to adjust for the minimum filter box width.
   * @param state The current IrisGridPivotMetricState
   */
  private resetHeaderWidthsIfFilterBarChanged(
    state: IrisGridPivotMetricState
  ): void {
    const { isFilterBarShown } = state;

    if (this.cachedIsFilterBarShown !== isFilterBarShown) {
      this.resetCalculatedHeaderGroupWidths();
    }
    this.cachedIsFilterBarShown = isFilterBarShown;
  }

  getColumnHeaderGroupWidth(
    modelColumn: ModelIndex,
    depth: number,
    state: IrisGridPivotMetricState,
    maxColumnWidth: number
  ): number {
    const baseWidth = super.getColumnHeaderGroupWidth(
      modelColumn,
      depth,
      state,
      maxColumnWidth
    );

    // If modelColumn and depth correspond to a key column group,
    // and the filter bar is visible, add space for the filter box
    const { isFilterBarShown, model } = state;

    if (!isFilterBarShown) {
      return baseWidth;
    }

    const group = model.getColumnHeaderGroup(modelColumn, depth);
    if (!isPivotColumnHeaderGroup(group) || !group.isKeyColumnGroup) {
      return baseWidth;
    }

    const { theme } = state;
    const { columnSourceFilterMinWidth } = theme;

    return baseWidth + columnSourceFilterMinWidth;
  }

  /**
   * Calculate the width needed for the column source labels
   * @param model The IrisGridPivotModel instance
   * @param state The current IrisGridPivotMetricState
   * @returns The calculated width for the column source labels
   */
  calculateColumnSourceLabelWidth(
    model: IrisGridPivotModel,
    state: IrisGridPivotMetricState
  ): number {
    const { theme } = state;
    const { headerHorizontalPadding, maxColumnWidth } = theme;
    const keyColumnGroups = getKeyColumnGroups(model);

    return this.getCachedColumnSourceLabelWidth(
      keyColumnGroups,
      headerHorizontalPadding,
      maxColumnWidth,
      state
    );
  }

  /**
   * Gets the metrics for the current state. This method has to be called before setColumnSize or resetColumnSize.
   * @param state The current IrisGridPivotMetricState
   * @returns The metrics for the current state
   */
  getMetrics(state: IrisGridPivotMetricState): PivotGridMetrics {
    const { model } = state;

    if (!isIrisGridPivotModel(model)) {
      // Transient: this calculator lives in the host's component state and a
      // pivot-config swap can pair it with a non-pivot model for a frame
      // before the host rebuilds the calculator on COLUMNS_CHANGED. Fall back
      // to base metrics (with a zero source-label width) instead of throwing;
      // the next render installs the correct calculator.
      return {
        ...super.getMetrics(state),
        columnSourceLabelWidth: 0,
      };
    }

    // Update column widths if columns in the cached model don't match the current model passed in the state
    const columnSourceLabelWidth = this.calculateColumnSourceLabelWidth(
      model,
      state
    );

    this.resetHeaderWidthsIfFilterBarChanged(state);

    return {
      ...super.getMetrics(state),
      columnSourceLabelWidth,
    };
  }

  /**
   * Get metrics for positioning the filter bar input field.
   * @param index The visible index of the column to get the filter box coordinates for
   * @param state The current IrisGridMetricState
   * @param metrics The grid metrics
   * @returns Coordinates for the filter input field, or null if positioning cannot be calculated
   */
  // eslint-disable-next-line class-methods-use-this
  getFilterInputCoordinates(
    index: VisibleIndex,
    state: IrisGridPivotMetricState,
    metrics: PivotGridMetrics
  ): { x: number; y: number; width: number; height: number } | null {
    if (index >= 0) {
      return super.getFilterInputCoordinates(index, state, metrics);
    }

    const { model, theme } = state;
    if (!isIrisGridPivotModel(model)) {
      return null;
    }

    const { gridY, columnSourceLabelWidth } = metrics;

    const { columnSourceFilterMinWidth, filterBarHeight } = theme;

    // Find the key column group for this source index
    // index is negative (-1, -2, etc.), and depth is positive (1, 2, etc.)
    const depth = -index;
    const keyColumnGroup = model.getColumnHeaderGroup(0, depth);

    if (
      keyColumnGroup == null ||
      !isPivotColumnHeaderGroup(keyColumnGroup) ||
      !keyColumnGroup.isKeyColumnGroup
    ) {
      return null;
    }

    // Get the coordinates of the key column group
    const groupCoords = getColumnHeaderCoordinates(
      { metrics, theme, model } as IrisGridPivotRenderState,
      keyColumnGroup
    );

    if (groupCoords == null) {
      return null;
    }

    const { x1, x2 } = groupCoords;
    const columnSourceFilterWidth = Math.max(
      columnSourceFilterMinWidth,
      x2 - x1 - columnSourceLabelWidth
    );

    const x = x2 - columnSourceFilterWidth;
    const y =
      gridY - theme.columnHeaderHeight - (1 - index) * (filterBarHeight ?? 0);

    return {
      x,
      y,
      width: columnSourceFilterWidth + 1, // cover right border
      height: (filterBarHeight ?? 0) - 1, // remove bottom border
    };
  }

  /**
   * Include the columnBy sources (negative indexes) so IrisGrid renders
   * advanced filter buttons and menus for them.
   * @param state The current IrisGridMetricState
   * @param metrics The grid metrics
   * @returns The column indexes to render advanced filter UI for
   */
  getAdvancedFilterColumns(
    state: IrisGridPivotMetricState,
    metrics: PivotGridMetrics
  ): readonly VisibleIndex[] {
    const { model } = state;
    const baseColumns = super.getAdvancedFilterColumns(state, metrics);
    if (!isIrisGridPivotModel(model)) {
      return baseColumns;
    }
    const sourceIndexes = getKeyColumnGroups(model).map(group => -group.depth);
    return [...sourceIndexes, ...baseColumns];
  }

  /**
   * Anchor the advanced filter menu for columnBy sources to the right edge of
   * the source filter box when the filter bar is shown, otherwise to the
   * key column group header.
   * @param index The visible index of the column
   * @param state The current IrisGridMetricState
   * @param metrics The grid metrics
   * @returns Coordinates for the menu anchor, or null if the menu should not be rendered
   */
  getAdvancedFilterMenuCoordinates(
    index: VisibleIndex,
    state: IrisGridPivotMetricState,
    metrics: PivotGridMetrics
  ): { x: number; y: number; width: number; height: number } | null {
    if (index >= 0) {
      return super.getAdvancedFilterMenuCoordinates(index, state, metrics);
    }

    const { model, isFilterBarShown, theme } = state;
    if (!isIrisGridPivotModel(model)) {
      return null;
    }

    if (isFilterBarShown) {
      const filterCoords = this.getFilterInputCoordinates(
        index,
        state,
        metrics
      );
      if (filterCoords == null) {
        return null;
      }
      const { x, y, width, height } = filterCoords;
      return {
        x:
          x +
          width -
          IrisGridMetricCalculator.ADVANCED_FILTER_MENU_ANCHOR_WIDTH,
        y,
        width: IrisGridMetricCalculator.ADVANCED_FILTER_MENU_ANCHOR_WIDTH,
        height,
      };
    }

    const depth = -index;
    const keyColumnGroup = model.getColumnHeaderGroup(0, depth);
    if (
      !isPivotColumnHeaderGroup(keyColumnGroup) ||
      !keyColumnGroup.isKeyColumnGroup
    ) {
      return null;
    }

    const groupCoords = getColumnHeaderCoordinates(
      { metrics, theme, model } as IrisGridPivotRenderState,
      keyColumnGroup
    );
    if (groupCoords == null) {
      return null;
    }

    // Header rows are stacked from the top of the canvas regardless of the filter bar state
    const { columnHeaderHeight, columnHeaderMaxDepth } = metrics;
    const { x1, x2 } = groupCoords;
    return {
      x: x1,
      y: (columnHeaderMaxDepth - 1 - depth) * columnHeaderHeight,
      width: x2 - x1,
      height: columnHeaderHeight,
    };
  }

  /**
   * Calculate the new left index to bring the given column into view.
   * @param column The column that should be scrolled into view
   * @param state The current IrisGridMetricState
   * @param metrics The grid metrics
   * @returns The left column index to scroll to, or null if no scroll is needed
   */
  getScrollLeftForColumn(
    column: VisibleIndex,
    state: IrisGridMetricState,
    metrics: GridMetrics
  ): VisibleIndex | null {
    if (column < 0) {
      return null;
    }

    return super.getScrollLeftForColumn(column, state, metrics);
  }
}

export default IrisGridPivotMetricCalculator;
