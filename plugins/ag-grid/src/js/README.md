# Deephaven JS Plugin for AG Grid

This package can be used to display Deephaven tables using [AG Grid](https://www.ag-grid.com/). It is currently in a beta state.

## Usage

The easiest way to use this plugin is to import and use the provided `AgGridView` component directly. You must wrap it with an `ApiContext.Provider` to provide the Deephaven API instance:

```tsx
import React from 'react';
import type { dh as DhType } from '@deephaven/jsapi-types';
// Only if using Core+ features
import type { dh as CorePlusDhType } from '@deephaven-enterprise/jsapi-coreplus-types';
import { AgGridView } from '@deephaven/js-plugin-ag-grid';
import { ApiContext } from '@deephaven/jsapi-bootstrap';

function DeephavenAgGridComponent({
  api,
  table,
}: {
  api: typeof DhType;
  table: DhType.Table | DhType.TreeTable | CorePlusDhType.PivotTable;
}) {
  return (
    <ApiContext.Provider value={api}>
      <AgGridView table={table} />
    </ApiContext.Provider>
  );
}
```

### Formatting

You can pass in custom `Settings` to the `AgGridView` component to configure the grid's formatting. For example, to apply the Singapore time zone, display time down to the nanosecond, and show decimals to 4 places by default:

```tsx
import React, { useMemo } from 'react';
import type { dh as DhType } from '@deephaven/jsapi-types';
import { AgGridView } from '@deephaven/js-plugin-ag-grid';
import { ApiContext } from '@deephaven/jsapi-bootstrap';

function FormattedAgGridComponent({
  api,
  table,
}: {
  api: typeof DhType;
  table: DhType.Table | DhType.TreeTable;
}) {
  const settings = useMemo(
    () => ({
      timeZone: 'Singapore',
      defaultDateTimeFormat: 'yyyy-MM-dd HH:mm:ss.SSSSSSSSS',
      defaultDecimalFormatOptions: {
        defaultFormatString: '###,##0.0000',
      },
    }),
    []
  );

  return (
    <ApiContext.Provider value={api}>
      <AgGridView table={table} settings={settings} />
    </ApiContext.Provider>
  );
}
```

### Row Model

`AgGridView` uses AG Grid's [Server-Side Row Model](https://www.ag-grid.com/react-data-grid/server-side-model/) by default. Pass `rowModelType="viewport"` to use the [Viewport Row Model](https://www.ag-grid.com/react-data-grid/viewport/) instead:

```tsx
<AgGridView table={table} rowModelType="viewport" />
```

## Advanced Usage

You can import the datasource directly if you want to manipulate the `AgGridReact` component directly. Import the `DeephavenServerSideDatasource` and use it with your AG Grid view. The datasource provides the `viewSubscription` that streams updates for the rows in view, and the row IDs it uses:

```tsx
import React, { useMemo } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { dh as DhType } from '@deephaven/jsapi-types';
import {
  DeephavenServerSideDatasource,
  getServerSideRowId,
} from '@deephaven/js-plugin-ag-grid';

function DeephavenAgGridComponent({
  dh,
  table,
}: {
  dh: typeof DhType;
  table: DhType.Table;
}) {
  const datasource = useMemo(
    () => new DeephavenServerSideDatasource(dh, table),
    [dh, table]
  );
  return (
    <AgGridReact
      onGridReady={({ api }) => {
        // Set the API in the Grid when the grid is ready
        datasource.setGridApi(api);
      }}
      rowModelType="serverSide"
      serverSideDatasource={datasource}
      viewSubscription={datasource.viewSubscription}
      getRowId={getServerSideRowId}
      // Closes the server tables of a group's rows when it's collapsed
      purgeClosedRowNodes
      // ...other AG Grid properties
    />
  );
}
```

The `DeephavenViewportDatasource` works the same way with `rowModelType="viewport"` and `viewportDatasource={datasource}`.

The datasources close the tables they create when the grid is destroyed, but not the table passed in. Close it when you no longer need it.

## Details

### Server-Side Row Model

The `DeephavenServerSideDatasource` class is designed to work with AG Grid's [Server-Side Row Model](https://www.ag-grid.com/react-data-grid/server-side-model/). Each store, which holds the rows at the top level or the rows of an expanded group, loads blocks of rows with snapshots of a Deephaven table as you scroll. AG Grid's [View Subscription](https://www.ag-grid.com/react-data-grid/server-side-model-updating-view-subscription/) tells the datasource which loaded rows are in view, and the datasource subscribes to just those rows and applies their updates with transactions. When the rows in view move, or the number of rows changes, the store is refreshed.

- **Tables** are sorted and filtered on the server. Grouping rows creates a totals table for each group level, grouped by the next group column and filtered by the values of the parent groups, with the value columns aggregated. The leaf rows are the filtered table.
- **Tree tables and pivot tables** are already grouped by the server, which only provides one flattened viewport of their rows. They are loaded as one flat store, and the tree is shown in a separate tree column.

### Viewport Row Model

The `DeephavenViewportDatasource` class is designed to work with AG Grid's [Viewport Row Model](https://www.ag-grid.com/react-data-grid/viewport/). It fetches data from a Deephaven table and provides it to the grid as needed, based on the current viewport, which is defined by the first and last row indices. Grouping rows creates a rollup of the table.

### GridApi Integration

The `DeephavenViewportDatasource` requires the AG Grid `GridApi` to be passed in via the `setGridApi` method. This is necessary because we need to listen to events from the grid that are not provided through the `IViewportDatasource` interface, such as:

- Adding row aggregations (`columnRowGroupChanged`, `columnValueChanged`)
- Applying filters (`filterChanged`)
- Changing sorts (`sortChanged`)
- Expanding/collapsing row groups (`columnGroupOpened`)

Once the `GridApi` is set, the datasource calls `updateGridState` to apply any operations that the user has already configured in the AG Grid UI to the underlying Deephaven table using the JS API. The [`DeephavenViewportDatasource` listens to the grid's events](./src/datasources/DeephavenViewportDatasource.ts#115) and synchronizes them with the Deephaven table. Functions in the [utils](./src/utils/) map the Grid's state to operations that can be applied to the Deephaven Table object, which then applies the operation on the server side.

- [AgGridFilterUtils](./src/utils/AgGridFilterUtils.ts): Utility functions for mapping AG Grid filter models to Deephaven table operations.
- [AgGridSortUtils](./src/utils/AgGridSortUtils.ts): Utility functions for mapping AG Grid sort models to Deephaven table operations.
- [AgGridAggUtils](./src/utils/AgGridAggUtils.ts): Utility functions for mapping AG Grid aggregation and grouping models to Deephaven table operations.
- [AgGridPivotUtils](./src/utils/AgGridPivotUtils.ts): Utility functions for handling pivot tables in AG Grid with Deephaven.
- [AgGridFormatter](./src/utils/AgGridFormatter.ts): AG Grid formatter that takes Deephaven workspace settings to format columns.
