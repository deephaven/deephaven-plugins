from typing import Any

from deephaven import ui
from deephaven import empty_table, new_table
from deephaven.column import int_col, string_col
from deephaven.table import Table
from deephaven.ui.types import ContextMenuActionParams, RowDataMap
import deephaven.plot.express as dx

_t = empty_table(100).update(["x = i", "y = sin(i)"])
_stocks = dx.data.stocks(ticking=False)

t_alignment = ui.table(
    _t,
    format_=[
        ui.TableFormat(alignment="left"),
        ui.TableFormat(cols="x", alignment="center"),
    ],
)

t_background_color = ui.table(
    _t,
    format_=[
        ui.TableFormat(cols="x", if_="x > 5", background_color="salmon"),
        ui.TableFormat(cols="y", if_="y < 0", background_color="negative"),
        ui.TableFormat(cols="y", if_="y > 0", background_color="positive"),
    ],
)

t_color = ui.table(
    _t,
    format_=[
        ui.TableFormat(background_color="subdued-content-bg"),
        ui.TableFormat(
            cols="x", if_="x > 5", color="lemonchiffon", background_color="salmon"
        ),
        ui.TableFormat(cols="y", if_="y < 0", color="negative"),
        ui.TableFormat(cols="y", if_="y > 0", color="positive"),
    ],
)

t_color_column_source = ui.table(
    _t.update("bg_color = x % 2 == 0 ? `positive` : `negative`"),
    format_=[
        ui.TableFormat(cols="x", background_color="bg_color"),
    ],
    hidden_columns=["bg_color"],
)

t_priority = ui.table(
    _t,
    format_=[
        ui.TableFormat(background_color="accent-100"),
        ui.TableFormat(background_color="accent-200", if_="x > 0"),
        ui.TableFormat(background_color="accent-300", if_="x > 1"),
        ui.TableFormat(background_color="accent-400", if_="x > 2"),
        ui.TableFormat(background_color="accent-500", if_="x > 3"),
        ui.TableFormat(background_color="accent-600", if_="x > 4"),
    ],
)

t_value_format = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(value="0.00"),
        ui.TableFormat(cols="Timestamp", value="MM/dd/yyyy"),
        ui.TableFormat(cols=["Price", "Dollars"], value="$0.00"),
    ],
)

t_display_names = ui.table(
    _stocks,
    column_display_names={"Price": "Price (USD)", "Dollars": "$$$"},
)

from deephaven import ui
import deephaven.plot.express as dx


@ui.component
def toggle_table_component():
    with_format, set_with_format = ui.use_state(True)
    with_lower, set_with_lower = ui.use_state(False)
    with_databars, set_with_databars = ui.use_state(True)
    t = ui.use_memo(
        lambda: _stocks.update("SymColor=Sym==`FISH` ? `positive` : `salmon`"),
        [],
    )

    databar_formats = [
        ui.TableFormat(cols="Random", mode=ui.TableDatabar(value_placement="hide")),
        ui.TableFormat(
            cols="SPet500",
            mode=ui.TableDatabar(color="info", value_placement="overlap"),
        ),
        ui.TableFormat(
            cols="Size",
            mode=ui.TableDatabar(
                max=1000, direction="RTL", color=["notice", "positive"]
            ),
        ),
        ui.TableFormat(
            cols="Sym",
            mode=ui.TableDatabar(
                value_column="Price", color=["magenta-200", "magenta-800"]
            ),
        ),
    ]

    style_formats = [
        ui.TableFormat(value="0.00%"),
        ui.TableFormat(cols="Timestamp", value="E, dd MMM yyyy HH:mm:ss z"),
        ui.TableFormat(cols="Size", color="info", if_="Size < 10"),
        ui.TableFormat(cols="Size", color="notice", if_="Size > 100"),
        ui.TableFormat(cols=["Sym", "Exchange"], alignment="center"),
        ui.TableFormat(
            cols=["Sym", "Exchange"],
            background_color="negative",
            if_="Sym=`CAT`",
        ),
        ui.TableFormat(if_="Sym=`DOG`", color="oklab(0.6 -0.3 -0.25)"),
        ui.TableFormat(cols="Sym", color="SymColor"),
    ]

    format_rules = []
    if with_format:
        format_rules.extend(style_formats)
    if with_databars:
        format_rules.extend(databar_formats)

    return [
        ui.flex(
            ui.button(
                f"Turn formatting {'off' if with_format else 'on'}",
                on_press=lambda _: set_with_format(lambda prev: not prev),
            ),
            ui.button(
                f"Turn databars {'off' if with_databars else 'on'}",
                on_press=lambda _: set_with_databars(lambda prev: not prev),
            ),
            ui.button(
                "Original case" if with_lower else "Lowercase",
                on_press=lambda _: set_with_lower(lambda prev: not prev),
            ),
            direction="row",
        ),
        ui.table(
            t,
            hidden_columns=["SymColor"],
            format_=format_rules if format_rules else None,
            column_display_names=(
                {item: item.lower() for item in t.column_names} if with_lower else None
            ),
        ),
    ]


toggle_table = toggle_table_component()

aggs = [
    ui.TableAgg("count", cols=["Sym", "Exchange"]),
    ui.TableAgg("MAX", ignore_cols="Timestamp"),
    ui.TableAgg("Min", cols="Random"),
    ui.TableAgg("FiRsT", ignore_cols=["Sym", "Exchange"]),
    ui.TableAgg("Last"),
]

t_bottom_agg = ui.table(
    _stocks,
    aggregations=aggs,
)

t_top_agg = ui.table(
    _stocks,
    aggregations=aggs,
    aggregations_position="top",
)

t_single_agg = ui.table(
    _stocks,
    aggregations=ui.TableAgg("sum"),
)


@ui.component
def t_selection_component():
    selection, set_selection = ui.use_state([])
    selection_str = (
        ", ".join(
            [f"{row['Sym']['text']}/{row['Exchange']['text']}" for row in selection]
        )
        if len(selection) > 0
        else "None"
    )
    return ui.flex(
        ui.text(
            f"Selection: {selection_str}",
        ),
        ui.table(
            _stocks,
            on_selection_change=lambda d: set_selection(d),
            always_fetch_columns=["Sym", "Exchange"],
        ),
        direction="column",
    )


t_selection = t_selection_component()

# Small enough that every row is in the viewport. Sym repeats every 4 rows, so
# keying on Sym selects rows 3, 7 and 11 together.
_keyed_selection_source = empty_table(12).update(["Idx = i", "Sym = `S` + (i % 4)"])


@ui.component
def t_keyed_selection_component(table: Table, **key_props: Any):
    selection, set_selection = ui.use_state([])
    selection_str = ", ".join(str(row["Idx"]["value"]) for row in selection)
    return ui.flex(
        ui.text(f"Selection: {selection_str or 'None'}"),
        ui.table(
            table,
            on_selection_change=set_selection,
            always_fetch_columns=["Idx"],
            **key_props,
        ),
        direction="column",
    )


t_selection_server_keys = t_keyed_selection_component(
    _keyed_selection_source.with_keys("Sym")
)
t_selection_ui_keys = t_keyed_selection_component(
    _keyed_selection_source, with_keys="Sym"
)
t_selection_ui_unique_keys = t_keyed_selection_component(
    _keyed_selection_source, with_unique_keys="Idx"
)
# ui.table keys replace the keys set on the table
t_selection_ui_keys_override = t_keyed_selection_component(
    _keyed_selection_source.with_keys("Sym"), with_unique_keys="Idx"
)


@ui.component
def t_selection_key_toggle_component():
    is_keyed, set_is_keyed = ui.use_state(False)
    selection, set_selection = ui.use_state([])
    selection_str = ", ".join(str(row["Idx"]["value"]) for row in selection)
    return ui.flex(
        ui.switch("Keyed", is_selected=is_keyed, on_change=set_is_keyed),
        ui.text(f"Selection: {selection_str or 'None'}"),
        ui.table(
            _keyed_selection_source,
            on_selection_change=set_selection,
            always_fetch_columns=["Idx"],
            with_keys="Sym" if is_keyed else None,
        ),
        direction="column",
    )


t_selection_key_toggle = t_selection_key_toggle_component()


# Narrow columns only: a truncated cell renders an overflow button that swallows
# the mouse-down, so clicks in a wide column never reach selection handling.
_context_menu_source = empty_table(100).update(["Idx = i", "Sym = `S` + (i % 10)"])


@ui.component
def t_context_menu_selection_component(table: Table, **key_props: Any):
    selection_table, set_selection_table = ui.use_state(lambda: table.head(0))

    return ui.flex(
        ui.list_view(selection_table.view(["Sym"])),
        ui.table(
            table,
            context_menu={
                "title": "Set selection",
                "action": lambda d: set_selection_table(d["selected_rows"]),
            },
            **key_props,
        ),
        direction="column",
    )


t_context_menu_selection = t_context_menu_selection_component(_context_menu_source)

# with_keys makes IrisGrid send a KeyedSelection, which resolves by key value
# rather than by row position.
t_context_menu_keyed_selection = t_context_menu_selection_component(
    _context_menu_source.with_keys("Idx")
)
t_context_menu_ui_keyed_selection = t_context_menu_selection_component(
    _context_menu_source, with_keys="Idx"
)

# Odd values above 2^53, such as Big in row 1, cannot be represented exactly as
# a JS number. Keyed on Big so the context menu selection also round-trips long
# key values. Idx is only a narrow first column for clicks to land on (see
# _context_menu_source), so it is not described.
_numeric_source = (
    empty_table(3)
    .update(
        [
            "Idx = i",
            f"Big = {2**53 + 2}L + i",
            "Small = 10000000000L + i",
            "Inst = epochNanosToInstant(1794306601000000001L + i)",
        ]
    )
    .with_keys("Big")
)


def _describe_values(cells: RowDataMap) -> str:
    return " ".join(
        f"{name}={type(cell['value']).__name__}:{cell['value']}"
        for name, cell in cells.items()
        if name != "Idx"
    )


@ui.component
def t_numeric_values_component():
    row_text, set_row_text = ui.use_state("None")
    menu_text, set_menu_text = ui.use_state("None")

    def describe_menu(d: ContextMenuActionParams):
        selected = [row["Big"] for row in d["selected_rows"].iter_dict()]
        set_menu_text(f"{_describe_values(d['always_fetch_columns'])} {selected}")

    return ui.flex(
        ui.text(f"Row: {row_text}"),
        ui.text(f"Menu: {menu_text}"),
        ui.table(
            _numeric_source,
            on_row_press=lambda row: set_row_text(_describe_values(row)),
            always_fetch_columns=["Big", "Inst"],
            context_menu={"title": "Describe values", "action": describe_menu},
        ),
        direction="column",
    )


t_numeric_values = t_numeric_values_component()


t_databar_basic = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(cols="Price", mode=ui.TableDatabar(color="positive")),
    ],
)

t_databar_multi_cols = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(
            cols=["Price", "Size"],
            mode=ui.TableDatabar(color="info", value_placement="beside"),
        ),
    ],
)

t_databar_full_options = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(
            cols="Random",
            mode=ui.TableDatabar(
                min=-2,
                max=2,
                axis="middle",
                direction="LTR",
                value_placement="beside",
                color={"positive": "positive", "negative": "negative"},
                opacity=0.5,
                markers=[{"value": 1, "color": "info"}],
            ),
        ),
    ],
)

t_databar_conditional = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(
            cols="Size",
            if_="Size > 50",
            mode=ui.TableDatabar(color="positive", max=1000),
        ),
    ],
)

t_databar_priority = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(
            cols="Price",
            mode=ui.TableDatabar(color="info"),
        ),
        ui.TableFormat(
            cols="Price",
            if_="Index > 10",
            mode=ui.TableDatabar(color="positive"),
        ),
        ui.TableFormat(
            cols="Price",
            if_="Index < 5",
            mode=ui.TableDatabar(color="negative"),
        ),
    ],
)

t_databar_mixed = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(cols="Sym", background_color="lemonchiffon"),
        ui.TableFormat(cols="Price", mode=ui.TableDatabar(color="info")),
        ui.TableFormat(cols="Size", if_="Size > 100", color="positive"),
        ui.TableFormat(cols="Size", mode=ui.TableDatabar(color="salmon", opacity=0.5)),
    ],
)

t_databar_gradient = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(
            cols="Price",
            mode=ui.TableDatabar(color=["blue-400", "purple-800"]),
        ),
        ui.TableFormat(
            cols="Random",
            mode=ui.TableDatabar(
                color={
                    "positive": ["green-400", "green-800"],
                    "negative": ["red-400", "red-800"],
                },
                axis="middle",
            ),
        ),
    ],
)

t_databar_text_color = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(
            cols="Size", color="red", mode=ui.TableDatabar(color="purple-800")
        ),
    ],
)

t_databar_gradient_text_color = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(
            cols="Size",
            color="orange",
            mode=ui.TableDatabar(color=["negative", "positive"]),
        ),
    ],
)

t_databar_pos_neg_text_color = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(cols="Random", color="info", mode=ui.TableDatabar()),
    ],
)

_heatmap_t = empty_table(20).update(["x = i", "neg = i - 10"])

t_heatmap_basic = ui.table(
    _heatmap_t,
    format_=[
        ui.TableFormat(cols="x", background_color=ui.TableHeatmap()),
    ],
)

t_heatmap_diverging = ui.table(
    _heatmap_t,
    format_=[
        ui.TableFormat(cols="neg", background_color=ui.TableHeatmap(mid=0)),
    ],
)

t_heatmap_multistop = ui.table(
    _heatmap_t,
    format_=[
        ui.TableFormat(
            cols="x",
            background_color=ui.TableHeatmap(
                gradient=["blue-600", "cyan-300", "yellow-300", "red-600"]
            ),
        ),
    ],
)

t_heatmap_positioned_stops = ui.table(
    _heatmap_t,
    format_=[
        ui.TableFormat(
            cols="x",
            background_color=ui.TableHeatmap(
                gradient=[(0, "green-600"), (0.2, "white"), (1, "red-600")]
            ),
        ),
    ],
)

t_heatmap_text_color = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(cols="Random", color=ui.TableHeatmap(gradient="viridis")),
    ],
)

t_heatmap_both = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(
            cols="Price",
            color=ui.TableHeatmap(gradient=["white", "black"]),
            background_color=ui.TableHeatmap(gradient="inferno"),
        ),
    ],
)

t_heatmap_databar_overlay = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(
            cols="Price",
            background_color=ui.TableHeatmap(gradient="magma"),
            mode=ui.TableDatabar(color="white"),
        ),
    ],
)

t_heatmap_databar_mixed = ui.table(
    _stocks,
    format_=[
        ui.TableFormat(
            cols="Price", background_color=ui.TableHeatmap(gradient="cividis")
        ),
        ui.TableFormat(
            cols="Random",
            mode=ui.TableDatabar(color="info", axis="middle"),
        ),
    ],
)

_programmatic_sort_data = new_table(
    [
        string_col("Name", [f"R{i:02d}" for i in range(1, 21)]),
        int_col(
            "SepalLength",
            [
                51,
                -49,
                64,
                58,
                -32,
                47,
                53,
                -41,
                60,
                55,
                -28,
                62,
                44,
                -36,
                57,
                50,
                -22,
                59,
                46,
                -30,
            ],
        ),
    ]
)

t_programmatic_sort_asc = ui.table(
    _programmatic_sort_data,
    sorts=ui.TableSort(column="SepalLength", direction="ASC"),
)

t_programmatic_sort_abs_desc = ui.table(
    _programmatic_sort_data,
    sorts=ui.TableSort(column="SepalLength", direction="DESC", is_abs=True),
)


# Small explicit table so `Sym` is the first column, giving the e2e tests a
# deterministic column position to click, and so no two rows tie on `Size`,
# which would leave the sorted row order unstable.
_persist_table = new_table(
    [
        string_col("Sym", ["CAT", "DOG", "BEAR", "FISH", "CAT", "DOG", "BEAR"]),
        int_col("Size", [10, 20, 30, 40, 50, 60, 70]),
    ]
)


@ui.component
def t_controlled_component():
    # Passing `sorts` and `quick_filters` makes them controlled;
    # server changes re-apply to the grid.
    sorts, set_sorts = ui.use_state([ui.TableSort(column="Size", direction="ASC")])
    quick_filters, set_quick_filters = ui.use_state({"Sym": "CAT"})
    return [
        ui.button(
            "Update sort and filter",
            on_press=lambda _: (
                set_sorts([ui.TableSort(column="Size", direction="DESC")]),
                set_quick_filters({"Sym": "DOG"}),
            ),
        ),
        ui.table(
            _persist_table,
            sorts=sorts,
            on_sorts_change=set_sorts,
            quick_filters=quick_filters,
            on_quick_filters_change=set_quick_filters,
            show_quick_filters=True,
        ),
    ]


t_controlled = t_controlled_component()

# Default props set the initial state. User changes are persisted and restored
# on reload.
t_default = ui.table(
    _persist_table,
    default_sorts=ui.TableSort(column="Size", direction="ASC"),
    default_quick_filters={"Sym": "CAT"},
    show_quick_filters=True,
)


def _format_sorts(sorts: list[Any]) -> str:
    def describe(sort: Any) -> str:
        if isinstance(sort, ui.TableSort):
            column, direction, is_abs = sort.column, sort.direction, sort.is_abs
        else:
            column, direction, is_abs = (
                sort["column"],
                sort["direction"],
                sort.get("is_abs", False),
            )
        return f"{column}:{direction}{':ABS' if is_abs else ''}"

    return ", ".join(describe(sort) for sort in sorts) if sorts else "None"


def _format_quick_filters(quick_filters: dict[str, str]) -> str:
    return (
        ", ".join(f"{col}={value}" for col, value in sorted(quick_filters.items()))
        if quick_filters
        else "None"
    )


@ui.component
def t_controlled_roundtrip_component():
    # Both controlled. User changes in the grid flow up through the callbacks and
    # back down as the new controlled values.
    sorts, set_sorts = ui.use_state([ui.TableSort(column="Size", direction="ASC")])
    quick_filters, set_quick_filters = ui.use_state({"Sym": "CAT"})
    return ui.flex(
        ui.text(f"Sorts: {_format_sorts(sorts)}"),
        ui.text(f"Filters: {_format_quick_filters(quick_filters)}"),
        ui.table(
            _persist_table,
            sorts=sorts,
            on_sorts_change=set_sorts,
            quick_filters=quick_filters,
            on_quick_filters_change=set_quick_filters,
            show_quick_filters=True,
        ),
        direction="column",
    )


t_controlled_roundtrip = t_controlled_roundtrip_component()


@ui.component
def t_sorts_controlled_component():
    # `sorts` is controlled; `default_quick_filters` is only the initial state, so
    # later changes to it are ignored.
    sorts, set_sorts = ui.use_state([ui.TableSort(column="Size", direction="ASC")])
    quick_filters, set_quick_filters = ui.use_state({"Sym": "CAT"})
    return ui.flex(
        ui.button(
            "Update sort and filter",
            on_press=lambda _: (
                set_sorts([ui.TableSort(column="Size", direction="DESC")]),
                set_quick_filters({"Sym": "BEAR"}),
            ),
        ),
        ui.table(
            _persist_table,
            sorts=sorts,
            on_sorts_change=set_sorts,
            default_quick_filters=quick_filters,
            show_quick_filters=True,
        ),
        direction="column",
    )


t_sorts_controlled = t_sorts_controlled_component()


@ui.component
def t_quick_filters_controlled_component():
    # `quick_filters` is controlled; `default_sorts` is only the initial state, so
    # later changes to it are ignored.
    sorts, set_sorts = ui.use_state([ui.TableSort(column="Size", direction="ASC")])
    quick_filters, set_quick_filters = ui.use_state({"Sym": "CAT"})
    return ui.flex(
        ui.button(
            "Update sort and filter",
            on_press=lambda _: (
                set_sorts([ui.TableSort(column="Size", direction="DESC")]),
                set_quick_filters({"Sym": "BEAR"}),
            ),
        ),
        ui.table(
            _persist_table,
            default_sorts=sorts,
            quick_filters=quick_filters,
            on_quick_filters_change=set_quick_filters,
            show_quick_filters=True,
        ),
        direction="column",
    )


t_quick_filters_controlled = t_quick_filters_controlled_component()


@ui.component
def t_sorts_read_only_component():
    # Only sorting is locked down; the quick filter bar stays editable.
    sorts, set_sorts = ui.use_state([ui.TableSort(column="Size", direction="ASC")])
    quick_filters, set_quick_filters = ui.use_state({"Sym": "CAT"})
    return ui.flex(
        ui.text(f"Sorts: {_format_sorts(sorts)}"),
        ui.text(f"Filters: {_format_quick_filters(quick_filters)}"),
        ui.table(
            _persist_table,
            sorts=sorts,
            on_sorts_change=set_sorts,
            quick_filters=quick_filters,
            on_quick_filters_change=set_quick_filters,
            show_quick_filters=True,
            is_sorts_read_only=True,
        ),
        direction="column",
    )


t_sorts_read_only = t_sorts_read_only_component()


@ui.component
def t_quick_filters_read_only_component():
    # Only the quick filter bar is locked down; sorting stays available.
    sorts, set_sorts = ui.use_state([ui.TableSort(column="Size", direction="ASC")])
    quick_filters, set_quick_filters = ui.use_state({"Sym": "CAT"})
    return ui.flex(
        ui.text(f"Sorts: {_format_sorts(sorts)}"),
        ui.text(f"Filters: {_format_quick_filters(quick_filters)}"),
        ui.table(
            _persist_table,
            sorts=sorts,
            on_sorts_change=set_sorts,
            quick_filters=quick_filters,
            on_quick_filters_change=set_quick_filters,
            show_quick_filters=True,
            is_quick_filters_read_only=True,
        ),
        direction="column",
    )


t_quick_filters_read_only = t_quick_filters_read_only_component()

from deephaven import agg

_rollup_source = empty_table(100).update(
    ["Group = (int)(i % 5)", "Subgroup = (int)(i % 3)", "Value = (double)i"]
)
_rollup = _rollup_source.rollup(
    aggs=agg.avg(cols="AvgValue=Value"), by=["Group", "Subgroup"]
)
t_rollup = ui.table(_rollup)

t_rollup_format = ui.table(
    _rollup,
    format_=[
        ui.TableFormat(cols="AvgValue", background_color="accent-200"),
    ],
)

_tree_source = empty_table(7).update(
    [
        "ID = i",
        "Parent = i == 0 ? NULL_INT : (int)((i - 1) / 2)",
        "Value = i * 10",
    ]
)
_tree = _tree_source.tree(id_col="ID", parent_col="Parent")
t_tree = ui.table(_tree)
