# Table

Tables are wrappers for Deephaven tables that allow you to change how the table is displayed in the UI and handle user events.

## Example

```python order=t,_t
from deephaven import ui, empty_table

_t = empty_table(10).update("X=i")
t = ui.table(_t)
```

![Table Basic Example](../_assets/table_basic.png)

## UI recommendations

1. It is not necessary to use a UI table if you do not need any of its properties. You can just use the Deephaven table directly.
2. Use a UI table to show properties like filters as if the user had created them in the UI. Users can change the default values provided by the UI table, such as filters.
3. UI tables handle ticking tables automatically, so you can pass any Deephaven table to a UI table.

## Table data source

The first argument to `ui.table` is the table data source. This can be any Deephaven table, a URI to a table, or a string which will be resolved as a URI. See the [URI Element](uri.md) documentation for more information on how to use URIs with UI elements.

## Key columns

Use `with_keys` to mark one or more columns as the key that identifies each row. A selection on a keyed table follows rows by key value rather than by position, so it stays on the same rows when a ticking table adds, removes, or shifts rows. Only the UI table is keyed; the table you pass in is unchanged.

Use `with_unique_keys` instead when each key identifies at most one row. Key columns are not supported for rollup or tree tables.

```python order=t,_latest
from deephaven import ui, time_table

_latest = time_table("PT1s").update("Sym = `S` + (ii % 5)").last_by("Sym")
t = ui.table(_latest, with_unique_keys="Sym")
```

If the table already has key columns, such as from [`with_keys`](https://deephaven.io/core/pydoc/code/deephaven.table.html#deephaven.table.Table.with_keys), `ui.table` uses them unless you pass `with_keys` or `with_unique_keys`.

## Formatting

You can format the table using the `format_` prop. This prop takes a `ui.TableFormat` object or list of `ui.TableFormat` objects. `ui.TableFormat` is a dataclass that encapsulates the formatting options for a table. The full list of formatting options can be found in the [API Reference](#tableformat).

### Formatting rows and columns

Every formatting rule may optionally specify `cols` and `if_` properties. The `cols` property is a column name or list of column names to which the formatting rule applies. If `cols` is omitted, then the rule will be applied to the entire row. The `if_` property is a Deephaven formula that indicates a formatting rule should be applied conditionally. The `if_` property _must_ evaluate to a boolean. If `if_` is omitted, then the rule will be applied to every row. These may be combined to apply formatting to specific columns only when a condition is met.

> [!NOTE]
> The `if_` property is a Deephaven formula evaluated in the engine. You can think of it like adding a new boolean column using [`update_view`](https://deephaven.io/core/docs/reference/table-operations/select/update-view/).

The following example shows how to format the `Sym` and `Exchange` columns with a red background and white text when the `Sym` is `DOG`.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(
            cols=["Sym", "Exchange"],
            if_="Sym = `DOG`",
            background_color="red",
            color="white",
        )
    ],
)
```

### Formatting rule priority

The last matching formatting rule for each property will be applied. This means the lowest priority rules should be first in the list with higher priority rules at the end.

In the following example, the `Sym` column will have a red background with white text, and the rest of the table will have a blue background with white text.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(background_color="blue", color="white"),
        ui.TableFormat(cols="Sym", background_color="red"),
    ],
)
```

### Formatting values from a column source

Any string value for a formatting rule can be read from a column by specifying the column name as the value. Note that if a value matches a column name, it will always be used (i.e., the theme color `positive` can not be used as a direct value if there is also a column called `positive`). The following example sets the `background_color` of column `x` using the value of the `bg_color` column.

```python order=t,_t
from deephaven import empty_table, ui

_t = empty_table(100).update(["x = i", "y = sin(i)", "bg_color = x % 2 == 0 ? `positive` : `negative`"])

t = ui.table(
    _t,
    format_=[
        ui.TableFormat(cols="x", background_color="bg_color"),
    ],
    hidden_columns=["bg_color"],
)
```

### Formatting color

Formatting rules for colors support [theme colors](../creating-layouts/size-and-theme.md#color-palette), hex colors, or any valid CSS color (e.g., `red`, `#ff0000`, `rgb(255, 0, 0)`). It is **recommended to use Deephaven theme colors** when possible to maintain a consistent look and feel across the UI. Theme colors will also automatically update if the user changes the theme.

#### Formatting text color

The `color` property sets the text color of the cell. If a cell has a `background_color`, but no `color` set, the text color will be set to black or white depending on which contrasts better with the background color. Setting the `color` property will override this behavior.

The following example will make all text the foreground color except the `Sym` column, which will be white. In dark mode, the foreground color is white, and in light mode, it is black. In light mode, the `Sym` column will be nearly invisible because it is not a theme color.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(color="fg"),
        ui.TableFormat(cols="Sym", color="white"),
    ],
)
```

#### Formatting background color

The `background_color` property sets the background color of the cell. Setting the `background_color` without setting `color` will result in the text color automatically being set to black or white based on the contrast with the `background_color`.

The following example will make all the background color what is usually the foreground color. This means the table will have a white background with black text in dark theme and a black background with white text in light theme. The `Sym` column text will be the accent color in both themes.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(background_color="fg"),
        ui.TableFormat(cols="Sym", color="accent"),
    ],
)
```

### Formatting numeric values

> [!WARNING]
> Datetime values are considered numeric. If you provide a default format for numeric values, it will also apply to datetime values. It is recommended to specify `cols` when applying value formats.

Numeric values can be formatted using the `value` property. The `value` property is a string that follows [the GWT Java NumberFormat syntax](https://www.gwtproject.org/javadoc/latest/com/google/gwt/i18n/client/NumberFormat.html). If a numeric format is applied to a non-numeric column, it will be ignored.

This example will format the `Price` and `Dollars` columns with the dollar sign, a comma separator for every 3 digits, 2 decimal places, and a minimum of 1 digit to the left of the decimal point. The `Random` column will be formatted with 3 decimal places and will drop the leading zero if the absolute value is less than 1.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(cols=["Price", "Dollars"], value="$#,##0.00"),
        ui.TableFormat(cols="Random", value="#.000"),
    ],
)
```

### Formatting datetime and timestamp values

Datetime and timestamp values can be formatted using the `value` property. The `value` property is a string that follows [the GWT Java DateTimeFormat syntax](https://www.gwtproject.org/javadoc/latest/com/google/gwt/i18n/client/DateTimeFormat.html) with additional support for nanoseconds. You may provide up to 9 `S` characters after the decimal to represent partial seconds down to nanoseconds.

The following example formats the `Timestamp` column to show the short date of the week, day of the month, short month name, full year, hours, minutes, seconds, and microseconds with the user selected timezone.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(cols="Timestamp", value="E, dd MMM yyyy HH:mm:ss.SSSSSS z"),
    ],
)
```

### Formatting cell text alignment

You can control text alignment using the `alignment` property. This property accepts the values `left`, `center`, and `right`, overriding the default alignment based on the column type. By default, numeric columns are right-aligned, string columns are left-aligned, and date columns are center-aligned.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(cols="Sym", alignment="right"),
        ui.TableFormat(cols="Exchange", alignment="center"),
        ui.TableFormat(cols="Size", alignment="left"),
    ],
)
```

### Formatting databars

Table databars provide a visual representation of numeric data directly within table cells, making it easy to compare values at a glance. Databars appear as horizontal bars behind or alongside cell values.

To add a databar, set the `mode` of a `ui.TableFormat` to `ui.TableDatabar()`. The `cols` prop specifies which column(s) should display the databar.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[ui.TableFormat(cols="Price", mode=ui.TableDatabar())],
)
```

#### Value Column

The `value_column` prop allows you to use a different column's values for calculating the databar length while displaying the original column's values. This is useful for log-scaled visualizations or when displaying formatted text with calculated bar lengths.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(
            cols="Sym", mode=ui.TableDatabar(value_column="Price", color="info")
        )
    ],
)
```

#### Scale Configuration

The `min` and `max` props control the scaling of databars. These can be set to fixed values or reference other columns for dynamic scaling.

By default these props will change to the min and max of the values in the column.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(
            cols="Size", mode=ui.TableDatabar(min=0, max=1000, color="positive")
        ),
        ui.TableFormat(
            cols="Price", mode=ui.TableDatabar(min=0, max="Dollars", color="positive")
        ),
    ],
)
```

#### Axis Configuration

The `axis` prop controls how the zero point is positioned within the databar.

Options:

- `"proportional"` (default): relative to the min and max of the values
- `"middle"`: always centered, regardless of values in column
- `"directional"`: left-most or right-most, dependent on `direction` prop. The sign of the value is ignored, and the databar will show the magnitude of the value (i.e., -7 and 7 are the same).

```python
from deephaven import ui
import deephaven.plot.express as dx


t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(cols="Size", mode=ui.TableDatabar()),
        ui.TableFormat(cols="Price", mode=ui.TableDatabar(axis="middle")),
        ui.TableFormat(cols="Dollars", mode=ui.TableDatabar(axis="directional")),
    ],
)
```

#### Direction

The `direction` prop controls which direction the databar grows from its zero point.

Options:

- `"LTR"`: (left to right, default)
- `"RTL"`: (right to left)

```python
from deephaven import ui
import deephaven.plot.express as dx


t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(cols="Size", mode=ui.TableDatabar(direction="LTR")),
        ui.TableFormat(cols="Price", mode=ui.TableDatabar(direction="RTL")),
    ],
)
```

#### Value Placement

The `value_placement` prop controls how cell values are displayed relative to the databar.

Options:

- `"beside"` (default): to the right of the databar
- `"overlap"`: on top of the databar
- `"hide"`: not displayed

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(cols="Size", mode=ui.TableDatabar()),
        ui.TableFormat(cols="Price", mode=ui.TableDatabar(value_placement="overlap")),
        ui.TableFormat(cols="Dollars", mode=ui.TableDatabar(value_placement="hide")),
    ],
)
```

#### Color

The `color` prop defines the databar's color scheme. Use single colors for uniform appearance or color arrays for gradients.

```python
from deephaven import ui
import deephaven.plot.express as dx


t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(cols="Size", mode=ui.TableDatabar(color="info")),
        ui.TableFormat(
            cols="Price", mode=ui.TableDatabar(color=["negative", "positive"])
        ),
    ],
)
```

#### Opacity

The `opacity` prop controls the transparency of databars, accepting values from 0.0 (fully transparent) to 1.0 (fully opaque).

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(cols="Size", mode=ui.TableDatabar(color="info", opacity=0.3)),
    ],
)
```

#### Markers

The `markers` prop adds reference lines or thresholds to databars. Each marker requires a `value` (column name or constant) and `color`.

```python
from deephaven import ui
import deephaven.plot.express as dx


t = ui.table(
    dx.data.stocks(),
    format_=[
        ui.TableFormat(
            cols="Price",
            mode=ui.TableDatabar(
                color="positive",
                markers=[
                    {"value": "SPet500", "color": "accent"},
                    {"value": 50, "color": "notice"},
                ],
            ),
        )
    ],
)
```

### Formatting heatmaps

Table heatmaps color cells based on their numeric values, making it easy to identify high and low values at a glance.

To add a heatmap, set the `background_color` of a `ui.TableFormat` to `ui.TableHeatmap()`. The `cols` prop specifies which column(s) should display the heatmap.

```python
from deephaven import ui, empty_table

t = ui.table(
    empty_table(20).update(["x = i", "neg = i - 10"]),
    format_=[ui.TableFormat(cols="x", background_color=ui.TableHeatmap())],
)
```

#### Color Scales

The `gradient` prop defines the heatmap's color scale. You can use a named color scale or provide custom colors.

Available named scales:

- `"sequential"` (default): a theme-aware sequential gradient
- `"diverging"`: a theme-aware diverging gradient
- `"viridis"`, `"plasma"`, `"inferno"`, `"magma"`, `"cividis"`: scientific color scales

All named scales have a reversed variant with the suffix `_r` (e.g., `"viridis_r"`, `"sequential_r"`).

```python
from deephaven import ui, empty_table

t = ui.table(
    empty_table(20).update("x = i"),
    format_=[
        ui.TableFormat(cols="x", background_color=ui.TableHeatmap(gradient="viridis")),
    ],
)
```

#### Custom Colors

The `gradient` prop also accepts a list of colors for a custom gradient. Colors are evenly spaced across the range by default. For explicit positioning, use a list of `(position, color)` tuples where position is a value between 0 and 1.

```python
from deephaven import ui, empty_table

t = ui.table(
    empty_table(20).update("x = i"),
    format_=[
        ui.TableFormat(
            cols="x",
            background_color=ui.TableHeatmap(
                gradient=["blue-600", "cyan-300", "yellow-300", "red-600"]
            ),
        ),
    ],
)
```

The following example uses positioned stops to create a gradient that transitions quickly from green to white near the bottom of the range, then gradually from white to red across the rest.

```python
from deephaven import ui, empty_table

t = ui.table(
    empty_table(20).update("x = i"),
    format_=[
        ui.TableFormat(
            cols="x",
            background_color=ui.TableHeatmap(
                gradient=[(0, "green-600"), (0.2, "white"), (1, "red-600")]
            ),
        ),
    ],
)
```

#### Diverging Scales

The `mid` prop sets a midpoint for diverging color scales, creating a symmetric gradient around the midpoint value. This is useful for data with a meaningful center. When `mid` is set and no `gradient` is provided, the `"diverging"` color scale is applied by default.

```python
from deephaven import ui, empty_table

t = ui.table(
    empty_table(20).update("neg = i - 10"),
    format_=[
        ui.TableFormat(cols="neg", background_color=ui.TableHeatmap(mid=0)),
    ],
)
```

#### Scale Range

The `min` and `max` props control the range of the heatmap. These can be set to fixed numeric values or a column name to use that column's global minimum or maximum. Values outside the range are clamped to the nearest endpoint color.

By default these props will use the min and max of the values in the column.

```python
from deephaven import ui, empty_table

t = ui.table(
    empty_table(20).update("x = i"),
    format_=[
        ui.TableFormat(cols="x", background_color=ui.TableHeatmap(min=5, max=15)),
    ],
)
```

#### Text Color

Heatmaps can also be applied to text color by setting the `color` prop to `ui.TableHeatmap()` instead of `background_color`.

```python
from deephaven import ui, empty_table

t = ui.table(
    empty_table(20).update("x = i"),
    format_=[
        ui.TableFormat(cols="x", color=ui.TableHeatmap(gradient="viridis")),
    ],
)
```

## Aggregations

You can add aggregation rows to the table using `ui.TableAgg` with the `aggregations` prop. These will be shown as floating rows at the top or bottom of the table and account for any user-applied filters. The `aggregations_position` prop determines if aggregations are shown at the top or bottom of the table and defaults to the bottom. The full list of aggregations can be found in the "Aggregate Columns" section in the table sidebar menu and in our [JavaScript API docs](/core/client-api/javascript/classes/dh.AggregationOperation.html).

Aggregations will be applied to all columns that can use the chosen aggregation unless `cols` or `ignore_cols` are provided. If `cols` is provided, only the specified columns will be aggregated. If `ignore_cols` is provided, all columns which can be aggregated except those specified will be aggregated.

The following example show aggregations of the first row for each column, the last row for the `Timestamp` column, and the sum of all columns which can be summed except `Index` and `Random`. One table shows the aggregations at the bottom, and the other shows the aggregations at the top.

```python order=t_bottom,t_top
from deephaven import ui
import deephaven.plot.express as dx

aggs = [
    ui.TableAgg(agg="first"),
    ui.TableAgg(agg="last", cols="Timestamp"),
    ui.TableAgg(agg="sum", ignore_cols=["Index", "Random"])
]

t_bottom = ui.table(
    dx.data.stocks(),
    aggregations=aggs
)

t_top = ui.table(
    dx.data.stocks(),
    aggregations=aggs,
    aggregations_position="top"
)
```

## Events

### Press Events

You can listen for different user press events on a `ui.table`. There is both a `press` and `double_press` event for `row`, `cell`, and `column`. These events typically correspond to a click or double click on the table. The event payloads include table data related to the event. For `row` and `column` events, the corresponding data within the viewport will be sent to the event handler. The viewport is typically the visible area &plusmn; a window equal to the visible area (e.g., if rows 5-10 are visible, rows 0-15 will be in the viewport). Data specified via [`always_fetch_columns`](#always-fetching-some-columns) is also included.

Note that there is no row index in event data because the row index is not a safe way to reference a row between the client and server since the user could have manipulated the table, resulting in a different client order.

A `double_press` event will be preceded by 2 `press` events with the same data.

The following example shows how to listen for the different events and prints the event data to the console.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    on_row_press=lambda data: print(f"Row Press: {data}"),
    on_row_double_press=lambda data: print(f"Row Double Press: {data}"),
    on_cell_press=lambda data: print(f"Cell Press: {data}"),
    on_cell_double_press=lambda data: print(f"Cell Double Press: {data}"),
    on_column_press=lambda column: print(f"Column Press: {column}"),
    on_column_double_press=lambda column: print(f"Column Double Press: {column}"),
)
```

### Selection Events

The `on_selection_change` event is triggered when the user selects or deselects a row. The event data will contain all selected rows within the viewport as a list of dictionaries keyed by column name. There are a few caveats to the selection event.

1. The event will **only** send data from columns in the [`always_fetch_columns`](#always-fetching-some-columns) prop.
2. The event will **only** send data from rows that are visible in the viewport.
3. The event will **not** be triggered if a ticking table row is replaced or shifted. This may cause what the user sees after row shifts to differ from the selection event data.

With these caveats in mind, it is highly recommended that the `on_selection_change` event be used only with static tables. It is also recommended to only use this event for relatively small actions where you can see all selected rows at once.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    on_selection_change=lambda data: print(f"Selection: {data}"),
    always_fetch_columns=["Sym", "Exchange"],
)
```

### Always fetching some columns

Deephaven only fetches data for visible rows and columns within a window around the viewport (typically the viewport plus 1 page in all directions). This reduces the amount of data transferred between the server and client and allows tables with billions of rows to be displayed. Sometimes you may need to always fetch columns, such as a key column for a row press event. You can use the `always_fetch_columns` prop to specify columns that should always be fetched regardless of their visibility.

The `always_fetch_columns` prop takes a single column name, a list of column names, or a boolean to always fetch all columns. The data for these columns is included in row event data (e.g., `on_row_press`) and context menu callbacks.

When using event callbacks, include any columns referenced in the callback in `always_fetch_columns` to prevent undefined columns when users hide columns or scroll beyond the viewport.

> [!WARNING]
> Setting `always_fetch_columns` to `True` will fetch all columns and can be slow for tables with many columns.

This example shows how to use `always_fetch_columns` to always fetch the `Sym` column for a row press event. Without the `always_fetch_columns` prop, the press callback will fail because the `Sym` column is not fetched when hidden.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    hidden_columns=["Sym"],
    on_row_press=lambda d: print(d["Sym"]),
    always_fetch_columns="Sym",
)
```

## Context menu

Items can be added to the bottom of the `ui.table` context menu (right-click menu) by using the `context_menu` or `context_header_menu` props. The `context_menu` prop adds items to the cell context menu, while the `context_header_menu` prop adds items to the column header context menu. You can pass either a single dictionary for a single item or a list of dictionaries for multiple items.

Menu items must have a `title` and either an `action` or `actions` prop. They may have an `icon`, which is the name of the icon that will be passed to `ui.icon`.

The `action` prop is a callback that is called when the item is clicked and receives info about the cell that was clicked when the menu was opened.

The following example shows how to add a context menu item to the table and column header. When the context menu item is clicked, both actions print the cell's data.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    context_menu={
        "title": "Context item",
        "icon": "dhTruck",
        "action": lambda d: print("Context item", d),
    },
    context_header_menu={
        "title": "Header context menu item",
        "action": lambda d: print("Header context menu item", d),
    },
)
```

### Action data

The `action` callback receives a dictionary describing the cell that was clicked, along with the user's current selection.

| Key                    | Type    | Description                                                                                      |
| ---------------------- | ------- | ------------------------------------------------------------------------------------------------ |
| `value`                | `Any`   | The value of the cell.                                                                           |
| `text`                 | `str`   | The rendered text of the cell.                                                                   |
| `column_name`          | `str`   | The name of the column.                                                                          |
| `is_column_header`     | `bool`  | Whether the menu was opened on a column header.                                                  |
| `is_row_header`        | `bool`  | Whether the menu was opened on a row header.                                                     |
| `always_fetch_columns` | `dict`  | Values for the columns named in [`always_fetch_columns`](#always-fetching-some-columns).         |
| `selected_rows`        | `Table` | The selected rows as a Deephaven table. See [Acting on the selection](#acting-on-the-selection). |

### Acting on the selection

`data["selected_rows"]` is a static snapshot of the user's selection as a Deephaven table, so you can pass it to any table operation, plot it, or display it in another component.

The snapshot reflects what the user actually sees, including sorts, quick filters, column moves, and hidden columns applied in the UI. Selecting individual cells yields the full row, matching the rest of the Deephaven UI. If nothing is selected, the result is an empty table with the same schema.

```python
from deephaven import ui
import deephaven.plot.express as dx


@ui.component
def selection_chart():
    chart, set_chart = ui.use_state(None)

    def plot_selection(data):
        set_chart(dx.bar(data["selected_rows"], x="Sym", y="Price"))

    return [
        ui.table(
            dx.data.stocks(ticking=False),
            context_menu={"title": "Plot selection", "action": plot_selection},
        ),
        chart,
    ]


t = selection_chart()
```

Because `selected_rows` is a regular table, you can also read its values directly, for example with `iter_dict` or `deephaven.pandas.to_pandas`. The following example prints each selected row and lists the selected keys of a keyed table.

```python order=t,_latest
from deephaven import ui
import deephaven.plot.express as dx

_latest = dx.data.stocks().last_by("Sym").with_unique_keys("Sym")


@ui.component
def selected_keys_example():
    keys, set_keys = ui.use_state([])

    def print_selection(data):
        selected = data["selected_rows"]
        for row in selected.iter_dict():
            print(row["Sym"], row["Exchange"], row["Price"])
        set_keys([row["Sym"] for row in selected.iter_dict(cols=["Sym"])])

    return [
        ui.table(
            _latest,
            context_menu={"title": "Print selection", "action": print_selection},
        ),
        ui.text(f"Selected keys: {', '.join(keys) or 'none'}"),
    ]


t = selected_keys_example()
```

The selection is resolved the first time you access `selected_rows`, so actions that never read it cost nothing.

Because `selected_rows` is lazy, it is not included when you iterate over `data` or convert it to a plain dictionary (for example, with `{**data}` or `dict(data)`) until you have read it. To pass the full dictionary elsewhere, read `data["selected_rows"]` first, or use `data.copy()`, which keeps `selected_rows` lazy in the copy.

A few limits apply:

- Selections larger than 10,000 rows raise a `ValueError`. Narrow the selection before acting on it.
- Rollup and tree tables are not supported, because their rows are aggregates rather than source rows.
- Rows are matched by position, which is only reliable while rows are not shifting. For a ticking table, use [key columns](#key-columns) so the selection is matched by key value instead and stays correct as rows move.

### Sub-menus

The `actions` prop is an array of menu items that will be displayed in a sub-menu. If you specify `actions`, you cannot specify an `action` for the menu item. The action will be to show the sub-menu. Sub-menus can contain other sub-menus for deeply nested menus.

The following example shows how to add a context menu item and a nested menu item to the table. When the context menu item is clicked, the actions print the data of the cell.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    context_menu=[
        {
            "title": "Context item",
            "icon": "dhTruck",
            "action": lambda d: print("Context item", d),
        },
        {
            "title": "Nested menu",
            "actions": [
                {
                    "title": "Nested item 1",
                    "action": lambda d: print("Nested item 1", d),
                },
                {
                    "title": "Nested item 2",
                    "icon": "vsCheck",
                    "action": lambda d: print("Nested item 2", d),
                },
            ],
        },
    ],
)
```

### Dynamic menu items

Menu items can be dynamically created by passing a function as the context item. The function will be called with the data of the cell that was clicked when the menu was opened, and must return the menu items or None if you do not want to add context menu items based on the cell info.

The following example shows how to create a context menu item dynamically so that it appears only on the `sym` column. If a list of functions is provided, each will be called, and any items they return will be added to the context menu.

```python
from deephaven import ui
import deephaven.plot.express as dx


def create_context_menu(data):
    if data["column_name"] == "Sym":
        return {
            "title": f"Print {data['value']}",
            "action": lambda d: print(d["value"]),
        }
    return None


t = ui.table(dx.data.stocks(), context_menu=create_context_menu)
```

## Column order and visibility

You can freeze columns to the front of the table using the `frozen_columns` prop. Frozen columns will always be visible on the left side of the table, even when the user scrolls horizontally. The `frozen_columns` prop takes a list of column names to freeze.

You can also pin columns to the front or back of the table using the `front_columns` and `back_columns` props. Pinned columns will be moved to the front or back of the table and will not be moveable by the user. These columns will still scroll off the screen if the user needs to scroll horizontally. The `front_columns` and `back_columns` props take a list of column names to pin.

Columns can also be hidden by default using the `hidden_columns` prop. Note that users can still expand these columns if they want to see them. The columns will be collapsed by default. The `hidden_columns` prop takes a list of column names to hide.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    frozen_columns=["Sym", "Exchange"],
    front_columns=["Price"],
    back_columns=["Index"],
    hidden_columns=["Random"],
)
```

![Example of column order and visibility](../_assets/table_column_order.png)

## Column display names

You can set custom display names for columns using the `column_display_names` prop. The `column_display_names` prop takes a dictionary where the key is the column name and the value is the display name. The display name can be any string, so this can be used to show a user-friendly name that does not adhere to column naming rules.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(), column_display_names={"Price": "Price (USD)", "Side": "Buy/Sell"}
)
```

## Grouping columns

Columns can be grouped visually using the `column_groups` prop. Columns in a column group are moved so they are next to each other, and a header spanning all columns in the group is added. Columns can be rearranged within a group, but they cannot be moved outside of the group without using the table sidebar menu.

The `column_groups` prop takes a list of dictionaries, each representing a column group. Each dictionary must have a `name` and `children` prop.

The `name` prop is the name of the column group. Column group names must follow the same guidelines as column names. Group names should be unique among all column names and group names.

The `children` prop is a list of column names or groups that belong to the group. Any columns or groups should only ever be listed as children in one group.

The `color` prop is optional and sets the color of the column group header.

Column groups may be nested by including the name of another group in the `children` list of a group.

The following example shows how to group columns and nest groups.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(
    dx.data.stocks(),
    column_groups=[
        {
            "name": "Sym_Info",
            "children": ["Sym", "Exchange"],
        },
        {"name": "Price_Info", "children": ["Size", "Price", "Dollars"]},
        {
            "name": "All_Info",
            "children": ["Sym_Info", "Price_Info"],
            "color": "#3b6bda",
        },
    ],
)
```

![Example of column groups](../_assets/table_column_groups.png)

## Quick filters

Quick filters are an easy way to filter the table while also showing the user what filters are currently applied. These filters are applied on the server via request from the client, so users may change the filters without affecting other users. Unlike a `where` statement to filter a table on the server, quick filters can be easily changed by the user.

Quick filters may be preferred if you have multiple servers or workers hosting your data. If, for example, the table is on another Deephaven instance, performing a `where` operation on the table may require copying all of the data from the host server into the server running Deephaven UI. With a quick filter, the filter can instead be applied directly on the server hosting the table.

Initial quick filters can be added with the `default_quick_filters` prop, a dictionary where the key is the column and the value is the filter to apply. Any changes the user makes to default quick filters are retained and persisted. Use `quick_filters` instead for [controlled quick filters](#controlled-quick-filters). In either case, `on_quick_filters_change` is called with the complete filter state whenever the user changes the filters.

The quick filter bar can be expanded by default with the `show_quick_filters` prop.

```python order=t2,t,_stocks
from deephaven import ui
import deephaven.plot.express as dx

_stocks = dx.data.stocks()

t = _stocks.where("Sym = `CAT`") # Applied when query is run

t2 = ui.table( # Filters applied when table is opened on the client
    _stocks,
    show_quick_filters=True,
    default_quick_filters={
        "Sym": "CAT",
        "Exchange": "TPET",
        "Price": ">=100"
    }
)
```

![Example of quick filters](../_assets/table_quick_filter.png)

### Controlled quick filters

Use the `quick_filters` prop to control the filters from your own state. The table always shows the filters in `quick_filters`. Changes the user makes are passed to `on_quick_filters_change` and are only applied when you update `quick_filters`. The callback is invoked with the complete filter state the user proposed, as a dictionary of column name to filter expression. Columns the user cleared are omitted from the dictionary.

In this example, the complete filter dictionary is kept in state so that filters the user adds to other columns are preserved. A `picker` drives the `Sym` filter, and its selection is derived from the filter state so it stays in sync when the user edits the filter bar directly.

```python order=t,_stocks
from deephaven import ui
import deephaven.plot.express as dx

_stocks = dx.data.stocks()


@ui.component
def ui_filtered_table(table):
    filters, set_filters = ui.use_state({"Sym": "CAT"})
    syms = ui.use_memo(lambda: table.select_distinct("Sym"), [table])

    return ui.flex(
        ui.picker(
            syms,
            label="Sym filter",
            selected_key=filters.get("Sym"),
            on_change=lambda sym: set_filters({**filters, "Sym": sym}),
        ),
        ui.table(
            table,
            show_quick_filters=True,
            quick_filters=filters,
            on_quick_filters_change=set_filters,
        ),
        direction="column",
    )


t = ui_filtered_table(_stocks)
```

Set `is_quick_filters_read_only` to prevent the user from changing the quick filters. Applied filters are still visible, but the filter bar is not editable and filter actions are disabled. This is useful alongside `quick_filters` to make it clear that the filters are controlled by the server.

```python order=t,_stocks
from deephaven import ui
import deephaven.plot.express as dx

_stocks = dx.data.stocks()

t = ui.table(
    _stocks,
    show_quick_filters=True,
    quick_filters={"Sym": "CAT"},
    is_quick_filters_read_only=True,
)
```

## Sort

You can set the initial sort state of a `ui.table` with the `default_sorts` prop. Use `sorts` instead for [controlled sorts](#controlled-sorts). These props control table UI state without changing the underlying table definition.

The `default_sorts` and `sorts` props accept:

- A single column name string (ascending sort)
- A `ui.TableSort` object
- A dictionary with a required `column` key and optional `direction` (`"ASC"` or `"DESC"`, default `"ASC"`) and `is_abs` (default `False`) keys. This is the same shape passed to `on_sorts_change`, so its result can be passed directly back to `sorts`.
- A list mixing column names, `ui.TableSort` objects, and dictionaries.

`default_sorts` seeds the initial client sort state. If the user changes the sort, that client state is persisted and restored on reload. In either case, `on_sorts_change` is called with the complete ordered sort state whenever the user changes the sorts.

```python order=data,t_mixed_sort_list,t_string_sort
from deephaven import ui, new_table
from deephaven.column import int_col, string_col

data = new_table(
    [
        string_col("Name", ["R01", "R02", "R03", "R04", "R05", "R06"]),
        string_col("Category", ["B", "A", "B", "A", "C", "C"]),
        int_col("SepalLength", [51, -149, 64, 58, -32, 58]),
    ]
)

t_mixed_sort_list = ui.table(
    data,
    default_sorts=[
        "Category",
        ui.TableSort(column="Name", direction="DESC"),
        ui.TableSort(column="SepalLength", direction="ASC", is_abs=True),
    ],
)

t_string_sort = ui.table(
    data,
    default_sorts="Name",
)
```

`ui.TableSort` supports:

- `column`: The column name to sort by.
- `direction`: `"ASC"` or `"DESC"`.
- `is_abs`: If `True`, sort by absolute value.

### Controlled sorts

Use the `sorts` prop to control the sorts from your own state. The table always shows the sorts in `sorts`; changes the user makes are passed to `on_sorts_change` and are applied only when you update `sorts`. The callback is invoked with the complete ordered sort state the user proposed, as a list of dictionaries with `column`, `direction`, and `is_abs` keys.

In this example, the complete sort list is kept in state so that user changes to the direction and absolute-value flag are preserved. A `picker` selects the primary sort column, and its selection is derived from the sort list so it stays in sync when the user sorts from the column header.

```python order=t,_stocks
from deephaven import ui
import deephaven.plot.express as dx

_stocks = dx.data.stocks()


@ui.component
def ui_sorted_table(table):
    sorts, set_sorts = ui.use_state([{"column": "Sym"}])
    sort_column = sorts[0]["column"] if sorts else None

    return [
        ui.picker(
            "Sym",
            "Exchange",
            "Price",
            label="Sort column",
            selected_key=sort_column,
            on_change=lambda column: set_sorts([{"column": column}]),
        ),
        ui.table(
            table,
            sorts=sorts,
            on_sorts_change=set_sorts,
        ),
    ]


t = ui_sorted_table(_stocks)
```

Set `is_sorts_read_only` to prevent the user from changing the sorts. Applied sorts are still visible, but sorting actions are disabled. This is useful alongside `sorts` to make it clear that the sorts are controlled by the server. Note that this does not affect `reverse`.

## Reverse

The table can be displayed in reverse order using the `reverse` prop. Using the reverse prop visually indicates to the user that the table is reversed via a colored bar under the column headers. Users can disable the reverse with the column header context menu or via a shortcut. The reverse is applied on the server in response to a client request. If both sorts and `reverse` are set, reverse is applied after sorting.

```python
from deephaven import ui
import deephaven.plot.express as dx

t = ui.table(dx.data.stocks(), reverse=True)
```

## API Reference

### Table

```{eval-rst}
.. dhautofunction:: deephaven.ui.table
```

### TableAgg

```{eval-rst}
.. dhautofunction:: deephaven.ui.TableAgg
```

### TableSort

```{eval-rst}
.. dhautofunction:: deephaven.ui.TableSort
```

### TableFormat

```{eval-rst}
.. dhautofunction:: deephaven.ui.TableFormat
```

### TableDatabar

```{eval-rst}
.. dhautofunction:: deephaven.ui.TableDatabar
```

### TableHeatmap

```{eval-rst}
.. dhautofunction:: deephaven.ui.TableHeatmap
```
