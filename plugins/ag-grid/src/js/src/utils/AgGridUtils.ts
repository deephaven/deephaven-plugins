import { type AgGridReactProps } from 'ag-grid-react';
import {
  AdvancedFilterModule,
  AllCommunityModule,
  ColumnsToolPanelModule,
  GroupFilterModule,
  PivotModule,
  RowGroupingModule,
  RowGroupingPanelModule,
  ServerSideRowModelApiModule,
  ServerSideRowModelModule,
  TreeDataModule,
  ViewportRowModelModule,
  ViewSubscriptionModule,
} from 'ag-grid-enterprise';

// eslint-disable-next-line import/prefer-default-export
export function getDefaultProps(): AgGridReactProps {
  return {
    modules: [
      // Not enabled by default, set `enableAdvancedFilter` to use it with the Server-Side Row Model
      AdvancedFilterModule,
      RowGroupingModule,
      RowGroupingPanelModule,
      GroupFilterModule,
      TreeDataModule,
      PivotModule,
      ViewportRowModelModule,
      ColumnsToolPanelModule,
      ServerSideRowModelModule,
      ServerSideRowModelApiModule,
      ViewSubscriptionModule,
      AllCommunityModule,
    ],
    defaultColDef: {
      filterParams: {
        buttons: ['reset', 'apply'],
      },
    },
    rowSelection: {
      mode: 'multiRow',
      checkboxes: false,
      headerCheckbox: false,
      enableClickSelection: true,
    },
    suppressCellFocus: true,
    rowStyle: {
      // Displays numbers as monospace figures. Keeps decimal alignment.
      fontVariantNumeric: 'tabular-nums',
    },
    // Set this to true, otherwise AG Grid will try and re-sort columns when we expand/collapse pivots
    enableStrictPivotColumnOrder: true,
    // We use a different separator because the default `_` is used often in column names.
    // `/` is not a valid Java identifier so is good as a separator.
    serverSidePivotResultFieldSeparator: '/',
    suppressAggFuncInHeader: true,
  };
}
