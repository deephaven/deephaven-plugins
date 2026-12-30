# Deephaven Plugin for AG Grid

Display Deephaven tables using [AG Grid](https://www.ag-grid.com/).

## Plugin Structure

The `src` directory contains the Python and JavaScript code for the plugin.  
Within the `src` directory, the `deephaven/ag_grid` directory contains the Python code, and the `js` directory contains the JavaScript code.

> **Note:** The Python package in this plugin is only used for development purposes and is not published. Only the JavaScript package is published.

The Python files have the following structure:  
[`AgGridMessageStream.py`](./src/deephaven/ag_grid/AgGridMessageStream.py) defines a simple Python class that can send messages to the client. It just sends the Deephaven table along.
[`AgGridType.py`](./src/deephaven/ag_grid/AgGridType.py) defines the Python type for the plugin (which is used for registration) and a simple message stream. These can be modified to handle different objects or messages. An initial message is sent from the Python side to the client, then additional messages can be sent back and forth.  
[`_register.py`](./src/deephaven/ag_grid/_register.py) registers the plugin with Deephaven. This file will not need to be modified for most plugins at the initial stages, but will need to be if the package is renamed or JavaScript files are moved.

The JavaScript files have the following structure:  
[`AgGridPlugin.ts`](./src/js/src/AgGridPlugin.ts) registers the plugin with Deephaven. This contains the client equivalent of the type in [`AgGridType.py`](./src/deephaven/ag_grid/AgGridType.py) and these should be kept in sync.  
[`AgGridWidget.tsx`](./src/js/src/AgGridWidget.tsx) defines the plugin panel and message handling. This is where messages are received when sent from the Python side of the plugin. It fetches the Deephaven table and passes it to the `AgGridView`.
[`AgGridView.tsx`](./src/js/src/AgGridView.tsx) defines the view for the plugin. This is where the AG Grid is created and updated with the data from the Deephaven table. This is a good starting point for wiring up more functionality from Deephaven table to AG Grid.

Additionally, the `test` directory contains Python tests for the plugin.  
It's recommended to use `tox` to run the tests, and the `tox.ini` file is included in the project.

## Building the Plugin

Use the [`plugin_builder.py`](../../README.md#using-plugin_builderpy) from the root directory to build the plugin.

## Using the Plugin

Once you have the plugin installed and the server started, you can wrap a Deephaven table with the `AgGrid` plugin:

```python
from deephaven import new_table
from deephaven.column import string_col, double_col
from deephaven.ag_grid import AgGrid

_result = new_table(
    [
        double_col("Doubles", [3.1, 5.45, -1.0]),
        string_col("Strings", ["Creating", "New", "Tables"]),
    ]
)

ag_result = AgGrid(_result)
```

![AG Grid example](ag-grid-example.png)

### Column Definitions

Pass `column_defs` to override properties on the [AG Grid column definitions](https://www.ag-grid.com/javascript-data-grid/column-definitions/) generated from the table schema. It maps a column name to the properties to merge on top of the generated definition. For example, to make filtering on the `Strings` column [case sensitive](https://www.ag-grid.com/javascript-data-grid/filter-set-filter-list/#enabling-value-case-sensitivity):

```python
ag_result = AgGrid(
    _result,
    column_defs={"Strings": {"filterParams": {"caseSensitive": True}}},
)
```

### Row Model

By default, the grid uses the AG Grid [Server-Side Row Model](https://www.ag-grid.com/javascript-data-grid/server-side-model/). It loads blocks of rows as you scroll, and uses a [View Subscription](https://www.ag-grid.com/javascript-data-grid/server-side-model-updating-view-subscription/) to stream updates only for the rows in view.

With a table, drag columns to **Row Groups** and **Values** in the **Columns** side panel to group and aggregate rows on the server. Each group level is a totals table of the filtered table, grouped by the next group column. Rollup and tree tables are already grouped by the server, so their rows are shown in a tree instead.

To use the AG Grid [Viewport Row Model](https://www.ag-grid.com/javascript-data-grid/viewport/) instead, pass `row_model="viewport"`:

```python
ag_result = AgGrid(_result, row_model="viewport")
```

#### Row Selection

Ungrouped table rows and rollup or tree table rows have no stable key, so their row IDs are their position in the table. If rows are added or removed above a selected row, or a node above it is expanded or collapsed, the selection stays at the same position and now shows a different record. Group rows and pivot rows are keyed by their group values, so their selection follows the record.

### Advanced Filter

The [Advanced Filter](https://www.ag-grid.com/javascript-data-grid/filter-advanced/) is supported with the Server-Side Row Model. It replaces the column filters, so it is not enabled by default. When embedding the grid with the `AgGridView` component from `@deephaven/js-plugin-ag-grid`, enable it with `agGridProps`:

```tsx
<AgGridView table={table} agGridProps={{ enableAdvancedFilter: true }} />
```

### Pivot Row Selection

With a Deephaven Enterprise pivot table, use `getPivotRowsFilter` to get the filters selecting the rows of the source table that make up the selected pivot rows. Apply them to a copy of the source table to show a ticking table of those rows:

```tsx
import { AgGridView, getPivotRowsFilter } from '@deephaven/js-plugin-ag-grid';

<AgGridView
  table={pivotTable}
  agGridProps={{
    onSelectionChanged: async ({ api }) => {
      const rows = api.getSelectedRows();
      if (rows.length === 0) return;
      const filters = getPivotRowsFilter(dh, pivotTable, sourceTable, rows);
      const selectedTable = await sourceTable.copy();
      selectedTable.applyFilter(filters);
      // Show selectedTable in another grid, and close it when it is no longer needed
    },
  }}
/>;
```

`getPivotRowsFilter` throws if a row source column has a type that can't be filtered by value, such as `LocalDate` or `LocalTime`.
