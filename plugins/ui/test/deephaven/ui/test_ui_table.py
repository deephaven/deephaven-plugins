from __future__ import annotations

from unittest.mock import Mock
from typing import Any, Callable, Dict, List
from deephaven.ui._internal import RootRenderContextProtocol
from deephaven.ui.types import QueryParams
from .BaseTest import BaseTestCase


class _TestRoot(RootRenderContextProtocol):
    """Minimal RootRenderContextProtocol implementation for tests."""

    def __init__(self, on_change_fn, on_queue_fn):
        self._on_change = on_change_fn
        self._on_queue_render_fn = on_queue_fn
        self._url: str = ""

    def on_change(self, update: Callable[[], None]) -> None:
        self._on_change(update)

    def on_queue_render(self, update: Callable[[], None]) -> None:
        self._on_queue_render_fn(update)

    def get_url(self) -> str:
        return self._url

    def set_url(self, url: str) -> None:
        self._url = url

    def get_query_params(self) -> QueryParams:
        """Get the current URL query parameters."""
        return dict()

    def set_query_params(self, query_params: QueryParams) -> None:
        """Update the URL query parameters."""
        pass


class UITableTestCase(BaseTestCase):
    def setUp(self) -> None:
        from deephaven import empty_table

        self.source = empty_table(100).update(["X = i", "Y = i * 2"])

    def expect_render(self, ui_table, expected_props: dict[str, Any]):
        from deephaven.ui._internal import RenderContext

        on_change = Mock()
        on_queue = Mock()
        context = RenderContext(_TestRoot(on_change, on_queue))
        result = ui_table.render()

        self.assertDictEqual(result, result | expected_props)

    def test_empty_ui_table(self):
        import deephaven.ui as ui

        t = ui.table(self.source)

        self.expect_render(t, {"table": self.source})

    def test_on_row_double_press(self):
        import deephaven.ui as ui

        def callback(row):
            pass

        t = ui.table(self.source, on_row_double_press=callback)

        self.assertIs(t.render()["onRowDoublePress"].callback, callback)

    def test_always_fetch_columns(self):
        import deephaven.ui as ui

        ui_table = ui.table(self.source)

        t = ui.table(self.source, always_fetch_columns="X")

        self.expect_render(
            t,
            {
                "alwaysFetchColumns": "X",
            },
        )

        t = ui.table(self.source, always_fetch_columns=["X", "Y"])

        self.expect_render(
            t,
            {
                "alwaysFetchColumns": ["X", "Y"],
            },
        )

        t = ui.table(self.source, always_fetch_columns=True)

        self.expect_render(
            t,
            {
                "alwaysFetchColumns": True,
            },
        )

    def test_default_quick_filters(self):
        import deephaven.ui as ui

        t = ui.table(self.source, default_quick_filters={"X": "X > 1", "Y": "Y < 2"})

        self.expect_render(
            t,
            {
                "defaultQuickFilters": {"X": "X > 1", "Y": "Y < 2"},
            },
        )

    def test_default_quick_filters_with_callback(self):
        import deephaven.ui as ui

        callback = Mock()
        t = ui.table(
            self.source,
            default_quick_filters={"X": "X > 1"},
            on_quick_filters_change=callback,
        )

        self.expect_render(
            t,
            {
                "defaultQuickFilters": {"X": "X > 1"},
                "onQuickFiltersChange": callback,
            },
        )

    def test_quick_filters(self):
        import deephaven.ui as ui

        t = ui.table(self.source, quick_filters={"X": "X > 1"})

        self.expect_render(
            t,
            {
                "quickFilters": {"X": "X > 1"},
            },
        )

        t = ui.table(
            self.source,
            quick_filters={"X": "X > 1", "Y": "Y < 2"},
        )

        self.expect_render(
            t,
            {
                "quickFilters": {"X": "X > 1", "Y": "Y < 2"},
            },
        )

    def test_controlled_quick_filters(self):
        import deephaven.ui as ui

        callback = Mock()
        t = ui.table(
            self.source,
            quick_filters={"X": "X > 1"},
            on_quick_filters_change=callback,
        )

        self.expect_render(
            t,
            {
                "quickFilters": {"X": "X > 1"},
                "onQuickFiltersChange": callback,
            },
        )

    def test_on_quick_filters_change(self):
        import deephaven.ui as ui

        callback = Mock()
        t = ui.table(self.source, on_quick_filters_change=callback)

        self.expect_render(t, {"onQuickFiltersChange": callback})

    def test_is_quick_filters_read_only(self):
        import deephaven.ui as ui

        t = ui.table(self.source)

        self.expect_render(t, {"isQuickFiltersReadOnly": False})

        t = ui.table(self.source, is_quick_filters_read_only=True)

        self.expect_render(t, {"isQuickFiltersReadOnly": True})

    def test_is_sorts_read_only(self):
        import deephaven.ui as ui

        t = ui.table(self.source)

        self.expect_render(t, {"isSortsReadOnly": False})

        t = ui.table(self.source, is_sorts_read_only=True)

        self.expect_render(t, {"isSortsReadOnly": True})

    def test_show_quick_filters(self):
        import deephaven.ui as ui

        t = ui.table(self.source)

        self.expect_render(
            t,
            {
                "showQuickFilters": False,
            },
        )

        t = ui.table(self.source, show_quick_filters=True)

        self.expect_render(
            t,
            {
                "showQuickFilters": True,
            },
        )

        t = ui.table(self.source, show_quick_filters=False)

        self.expect_render(
            t,
            {
                "showQuickFilters": False,
            },
        )

    def test_sorts_list(self):
        import deephaven.ui as ui

        t = ui.table(self.source, sorts=["X", "Y"])

        self.expect_render(
            t,
            {
                "sorts": [
                    {
                        "column": "X",
                        "direction": "ASC",
                        "isAbs": False,
                    },
                    {
                        "column": "Y",
                        "direction": "ASC",
                        "isAbs": False,
                    },
                ]
            },
        )

        t = ui.table(
            self.source,
            sorts=[
                "X",
                ui.TableSort(column="X", direction="DESC", is_abs=True),
                ui.TableSort(column="Y", direction="ASC", is_abs=False),
            ],
        )

        self.expect_render(
            t,
            {
                "sorts": [
                    {
                        "column": "X",
                        "direction": "ASC",
                        "isAbs": False,
                    },
                    {
                        "column": "X",
                        "direction": "DESC",
                        "isAbs": True,
                    },
                    {
                        "column": "Y",
                        "direction": "ASC",
                        "isAbs": False,
                    },
                ]
            },
        )

    def test_sorts(self):
        import deephaven.ui as ui

        t = ui.table(self.source, sorts="X")

        self.expect_render(
            t,
            {
                "sorts": [
                    {
                        "column": "X",
                        "direction": "ASC",
                        "isAbs": False,
                    }
                ]
            },
        )

        t = ui.table(self.source, sorts=ui.TableSort(column="X"))

        self.expect_render(
            t,
            {
                "sorts": [
                    {
                        "column": "X",
                        "direction": "ASC",
                        "isAbs": False,
                    }
                ]
            },
        )

        t = ui.table(
            self.source,
            sorts=ui.TableSort(column="X", direction="DESC", is_abs=True),
        )

        self.expect_render(
            t,
            {
                "sorts": [
                    {
                        "column": "X",
                        "direction": "DESC",
                        "isAbs": True,
                    }
                ]
            },
        )

    def test_controlled_sorts(self):
        import deephaven.ui as ui

        callback = Mock()
        t = ui.table(
            self.source,
            sorts=[
                "X",
                ui.TableSort(column="Y", direction="DESC", is_abs=True),
            ],
            on_sorts_change=callback,
        )

        self.expect_render(
            t,
            {
                "sorts": [
                    {
                        "column": "X",
                        "direction": "ASC",
                        "isAbs": False,
                    },
                    {
                        "column": "Y",
                        "direction": "DESC",
                        "isAbs": True,
                    },
                ],
                "onSortsChange": callback,
            },
        )

    def test_sorts_mapping(self):
        import deephaven.ui as ui

        t = ui.table(
            self.source,
            sorts=[
                {"column": "X", "direction": "DESC", "is_abs": True},
                {"column": "Y"},
            ],
        )

        self.expect_render(
            t,
            {
                "sorts": [
                    {"column": "X", "direction": "DESC", "isAbs": True},
                    {"column": "Y", "direction": "ASC", "isAbs": False},
                ]
            },
        )

    def test_on_sorts_change(self):
        import deephaven.ui as ui

        callback = Mock()
        t = ui.table(self.source, on_sorts_change=callback)

        self.expect_render(t, {"onSortsChange": callback})

    def test_sorts_invalid_direction(self):
        import deephaven.ui as ui

        self.assertRaises(
            ValueError,
            lambda: ui.table(
                self.source,
                sorts=ui.TableSort(column="X", direction="UP"),
            ),
        )

    def test_sorts_invalid_type(self):
        import deephaven.ui as ui

        self.assertRaises(
            ValueError,
            lambda: ui.table(self.source, sorts=1),
        )

        self.assertRaises(
            ValueError,
            lambda: ui.table(self.source, sorts=["X", 1]),
        )

    def test_default_sorts(self):
        import deephaven.ui as ui

        t = ui.table(self.source, default_sorts="X")

        self.expect_render(
            t,
            {
                "defaultSorts": [
                    {
                        "column": "X",
                        "direction": "ASC",
                        "isAbs": False,
                    }
                ]
            },
        )

        callback = Mock()
        t = ui.table(
            self.source,
            default_sorts=[
                "X",
                ui.TableSort(column="Y", direction="DESC", is_abs=True),
                {"column": "Z", "direction": "DESC"},
            ],
            on_sorts_change=callback,
        )

        self.expect_render(
            t,
            {
                "defaultSorts": [
                    {"column": "X", "direction": "ASC", "isAbs": False},
                    {"column": "Y", "direction": "DESC", "isAbs": True},
                    {"column": "Z", "direction": "DESC", "isAbs": False},
                ],
                "onSortsChange": callback,
            },
        )

    def test_default_sorts_invalid(self):
        import deephaven.ui as ui

        self.assertRaises(
            ValueError,
            lambda: ui.table(self.source, default_sorts=1),
        )

        self.assertRaises(
            ValueError,
            lambda: ui.table(
                self.source,
                default_sorts=ui.TableSort(column="X", direction="UP"),
            ),
        )

    def test_show_search(self):
        import deephaven.ui as ui

        t = ui.table(self.source)

        self.expect_render(
            t,
            {
                "showSearch": False,
            },
        )

        t = ui.table(self.source, show_search=True)

        self.expect_render(
            t,
            {
                "showSearch": True,
            },
        )

        t = ui.table(self.source, show_search=False)

        self.expect_render(
            t,
            {
                "showSearch": False,
            },
        )

    def test_front_columns(self):
        import deephaven.ui as ui

        t = ui.table(self.source, front_columns=["X"])

        self.expect_render(
            t,
            {
                "frontColumns": ["X"],
            },
        )

    def test_back_columns(self):
        import deephaven.ui as ui

        t = ui.table(self.source, back_columns=["X"])

        self.expect_render(
            t,
            {
                "backColumns": ["X"],
            },
        )

    def test_frozen_columns(self):
        import deephaven.ui as ui

        t = ui.table(self.source, frozen_columns=["X"])

        self.expect_render(
            t,
            {
                "frozenColumns": ["X"],
            },
        )

    def test_hidden_columns(self):
        import deephaven.ui as ui

        t = ui.table(self.source, hidden_columns=["X"])

        self.expect_render(
            t,
            {
                "hiddenColumns": ["X"],
            },
        )

    def test_column_groups(self):
        import deephaven.ui as ui

        t = ui.table(
            self.source,
            column_groups=[{"name": "Group", "children": ["X"], "color": "red"}],
        )

        self.expect_render(
            t,
            {
                "columnGroups": [
                    {
                        "name": "Group",
                        "children": ["X"],
                        "color": "red",
                    }
                ],
            },
        )

    def test_on_selection_change(self):
        import deephaven.ui as ui

        on_change = Mock()

        self.assertRaises(
            ValueError,
            lambda: ui.table(
                self.source,
                on_selection_change=on_change,
            ),
        )

        t = ui.table(
            self.source,
            on_selection_change=on_change,
            always_fetch_columns=["X"],
        )

        self.expect_render(t, {"alwaysFetchColumns": ["X"]})
        self.assertIs(t.render()["onSelectionChange"].callback, on_change)

    def test_press_callbacks_convert_long_and_instant_values(self):
        import deephaven.ui as ui

        # 2^53 + 1 cannot be represented exactly as a JS number, so the client
        # sends long and Instant (epoch nanos) values as strings.
        big = 2**53 + 1
        row = {
            "L": {"value": str(big), "text": "", "type": "long"},
            "BoxedL": {"value": str(big + 1), "text": "", "type": "java.lang.Long"},
            "I": {
                "value": "1794306601000000001",
                "text": "",
                "type": "java.time.Instant",
            },
            "S": {"value": "10", "text": "10", "type": "java.lang.String"},
            "N": {"value": None, "text": "", "type": "long"},
        }
        on_cell_press = Mock()
        on_row_press = Mock()
        on_selection_change = Mock()

        props = ui.table(
            self.source,
            on_cell_press=on_cell_press,
            on_row_press=on_row_press,
            on_selection_change=on_selection_change,
            always_fetch_columns=True,
        ).render()
        props["onCellPress"](row["L"])
        props["onRowPress"](row)
        props["onSelectionChange"]([row])

        self.assertEqual(on_cell_press.call_args.args[0]["value"], big)
        expected = {
            "L": big,
            "BoxedL": big + 1,
            "I": 1794306601000000001,
            "S": "10",
            "N": None,
        }
        received_row = on_row_press.call_args.args[0]
        self.assertEqual({k: v["value"] for k, v in received_row.items()}, expected)
        received_rows = on_selection_change.call_args.args[0]
        self.assertEqual(
            [{k: v["value"] for k, v in r.items()} for r in received_rows], [expected]
        )

    def test_wrapped_callback_accepts_zero_argument_callback(self):
        import deephaven.ui as ui
        from deephaven.ui._internal.utils import wrap_callable

        called = Mock()

        # Typed callbacks take the row, but zero-argument callbacks must still work.
        props = ui.table(
            self.source, on_row_press=lambda: called()  # type: ignore
        ).render()
        # The message stream wraps registered callables the same way.
        wrap_callable(props["onRowPress"])({"X": {"value": 1, "type": "int"}})

        called.assert_called_once()

    def test_wrapped_callback_keeps_identity_across_renders(self):
        import deephaven.ui as ui

        def callback(data):
            pass

        first = ui.table(self.source, on_cell_press=callback).render()["onCellPress"]
        second = ui.table(self.source, on_cell_press=callback).render()["onCellPress"]
        other = ui.table(self.source, on_row_press=callback).render()["onRowPress"]

        # Equal wrappers keep the same callable id across renders.
        self.assertEqual(first, second)
        self.assertEqual(hash(first), hash(second))
        # A different converter or the raw callback must get a different id.
        self.assertNotEqual(first, other)
        self.assertNotEqual(first, callback)

    def test_context_menu_converts_long_and_instant_values(self):
        from deephaven.ui.components.table import _add_selected_rows

        big = 2**53 + 1
        data = _add_selected_rows(
            {
                "value": str(big),
                "type": "long",
                "always_fetch_columns": {
                    "BoxedL": {
                        "value": str(big + 1),
                        "text": "",
                        "type": "java.lang.Long",
                    },
                    "I": {
                        "value": "1794306601000000001",
                        "text": "",
                        "type": "java.time.Instant",
                    },
                },
            },
            self.source,
        )

        self.assertEqual(data["value"], big)
        self.assertEqual(data["always_fetch_columns"]["BoxedL"]["value"], big + 1)
        self.assertEqual(
            data["always_fetch_columns"]["I"]["value"], 1794306601000000001
        )

    def test_databar_full_options(self):
        import deephaven.ui as ui
        from deephaven.ui.components.table import TableFormat, TableDatabar

        t = ui.table(
            self.source,
            format_=TableFormat(
                cols="X",
                mode=TableDatabar(
                    value_column="Y",
                    min=0,
                    max=100,
                    axis="middle",
                    direction="LTR",
                    value_placement="overlap",
                    color="blue",
                    opacity=0.7,
                    markers=[{"value": 50, "color": "red"}],
                ),
            ),
        )

        self.expect_render(
            t,
            {
                "format_": TableFormat(
                    cols="X",
                    mode=TableDatabar(
                        value_column="Y",
                        min=0,
                        max=100,
                        axis="middle",
                        direction="LTR",
                        value_placement="overlap",
                        color="blue",
                        opacity=0.7,
                        markers=[{"value": 50, "color": "red"}],
                    ),
                ),
            },
        )

    def test_databar_multiple_columns(self):
        import deephaven.ui as ui
        from deephaven.ui.components.table import TableFormat, TableDatabar

        t = ui.table(
            self.source,
            format_=[
                TableFormat(
                    cols=["X", "Y"],
                    mode=TableDatabar(
                        color="positive", markers=[{"value": 50, "color": "red"}]
                    ),
                ),
            ],
        )

        self.expect_render(
            t,
            {
                "format_": [
                    TableFormat(
                        cols=["X", "Y"],
                        mode=TableDatabar(
                            color="positive",
                            markers=[{"value": 50, "color": "red"}],
                        ),
                    ),
                ],
            },
        )

    def test_databar_conditional(self):
        import deephaven.ui as ui
        from deephaven.ui.components.table import TableFormat, TableDatabar

        t = ui.table(
            self.source,
            format_=TableFormat(
                cols="X",
                if_="X > 50",
                mode=TableDatabar(color="positive"),
            ),
        )

        self.expect_render(
            t,
            {
                "format_": TableFormat(
                    cols="X",
                    if_="X > 50",
                    mode=TableDatabar(color="positive"),
                ),
            },
        )

    def test_databar_mixed_formatting(self):
        import deephaven.ui as ui
        from deephaven.ui.components.table import TableFormat, TableDatabar

        t = ui.table(
            self.source,
            format_=[
                TableFormat(cols="X", background_color="accent-100"),
                TableFormat(cols="Y", mode=TableDatabar(color="blue")),
                TableFormat(cols="X", if_="X > 50", color="positive"),
            ],
        )

        self.expect_render(
            t,
            {
                "format_": [
                    TableFormat(cols="X", background_color="accent-100"),
                    TableFormat(cols="Y", mode=TableDatabar(color="blue")),
                    TableFormat(cols="X", if_="X > 50", color="positive"),
                ],
            },
        )

    def _column_values(self, tbl, name: str = "X") -> list:
        import deephaven.pandas as dhpd

        return dhpd.to_pandas(tbl)[name].tolist()

    def _resolve_ranged(self, ranges: list[dict]):
        from deephaven.ui.components.table import _resolve_selection

        return _resolve_selection(ranges, self.source)

    def test_resolve_selection_single_range(self):
        result = self._resolve_ranged([{"start_row": 2, "end_row": 4}])

        self.assertEqual(self._column_values(result), [2, 3, 4])

    def test_resolve_selection_multiple_ranges(self):
        # Ranges arrive already sorted ascending from the JS side.
        result = self._resolve_ranged(
            [
                {"start_row": 0, "end_row": 1},
                {"start_row": 5, "end_row": 6},
            ]
        )

        self.assertEqual(self._column_values(result), [0, 1, 5, 6])

    def test_resolve_selection_empty_preserves_schema(self):
        result = self._resolve_ranged([])

        self.assertEqual(result.size, 0)
        self.assertEqual(
            [c.name for c in result.columns], [c.name for c in self.source.columns]
        )

    def test_resolve_selection_skips_none_bounds(self):
        result = self._resolve_ranged(
            [
                {"start_row": 1, "end_row": 2},
                {"start_row": None, "end_row": None},
            ]
        )

        self.assertEqual(self._column_values(result), [1, 2])

    def _resolve_keyed(self, selected_keys: dict, tbl=None):
        from deephaven.ui.components.table import _resolve_keyed_selection

        return _resolve_keyed_selection(
            selected_keys, self.source if tbl is None else tbl
        )

    def test_resolve_keyed_selection(self):
        # X is an int column; inferring the key dtype from the JSON values yields
        # long, which where_in rejects as a key type mismatch.
        result = self._resolve_keyed(
            {"key_columns": ["X"], "key_values": [[3], [7]], "inverted": False}
        )

        self.assertEqual(self._column_values(result), [3, 7])

    def test_resolve_keyed_selection_inverted(self):
        result = self._resolve_keyed(
            {"key_columns": ["X"], "key_values": [[3], [7]], "inverted": True}
        )

        values = self._column_values(result)
        self.assertEqual(len(values), 98)
        self.assertNotIn(3, values)
        self.assertNotIn(7, values)

    def test_resolve_keyed_selection_empty_keys(self):
        # Mirrors createFilteredByKeysTable: empty means "none" unless inverted.
        none_selected = self._resolve_keyed(
            {"key_columns": ["X"], "key_values": [], "inverted": False}
        )
        self.assertEqual(none_selected.size, 0)

        all_selected = self._resolve_keyed(
            {"key_columns": ["X"], "key_values": [], "inverted": True}
        )
        self.assertEqual(all_selected.size, self.source.size)

    def test_resolve_keyed_selection_multiple_key_columns(self):
        from deephaven import empty_table

        source = empty_table(5).update(["Name = `row` + i", "Amount = (long) i * 10"])

        result = self._resolve_keyed(
            {
                "key_columns": ["Name", "Amount"],
                "key_values": [["row1", 10], ["row3", 30]],
                "inverted": False,
            },
            source,
        )

        self.assertEqual(self._column_values(result, "Name"), ["row1", "row3"])
        self.assertEqual(self._column_values(result, "Amount"), [10, 30])

    def test_resolve_keyed_selection_null_key(self):
        from deephaven import empty_table

        # A null among the values makes dtype inference produce PyObject, which
        # where_in rejects against the source String column.
        source = empty_table(3).update(["Key = i == 1 ? (String) null : `k` + i"])

        result = self._resolve_keyed(
            {"key_columns": ["Key"], "key_values": [[None]], "inverted": False},
            source,
        )

        # Only row 1 is null, so a single match means where_in is null-safe.
        self.assertEqual(result.size, 1)

    def test_resolve_keyed_selection_long_key_from_string(self):
        from deephaven import empty_table

        # 2^53 + 1 cannot be represented exactly as a JS number, so the client
        # sends long keys as strings.
        big = 2**53 + 1
        source = empty_table(3).update(f"Key = {big}L + i")

        result = self._resolve_keyed(
            {"key_columns": ["Key"], "key_values": [[str(big)]], "inverted": False},
            source,
        )

        self.assertEqual(self._column_values(result, "Key"), [big])

    def test_resolve_keyed_selection_instant_key_from_string(self):
        from deephaven import empty_table

        epoch_nanos = 1_794_306_601_000_000_001
        source = empty_table(3).update(f"Key = epochNanosToInstant({epoch_nanos}L + i)")

        result = self._resolve_keyed(
            {
                "key_columns": ["Key"],
                "key_values": [[str(epoch_nanos + 1)]],
                "inverted": False,
            },
            source,
        )

        self.assertEqual(result.size, 1)
        self.assertEqual(
            self._column_values(result.update("Nanos = epochNanos(Key)"), "Nanos"),
            [epoch_nanos + 1],
        )

    def test_resolve_keyed_selection_string_key_not_converted(self):
        from deephaven import empty_table

        # A numeric-looking string in a String column must stay a string.
        source = empty_table(3).update("Key = `` + (i * 10)")

        result = self._resolve_keyed(
            {"key_columns": ["Key"], "key_values": [["10"]], "inverted": False},
            source,
        )

        self.assertEqual(self._column_values(result, "Key"), ["10"])

    def test_selection_over_max_rows_raises(self):
        from deephaven import empty_table
        from deephaven.ui.components.table import _MAX_SELECTED_ROWS, _resolve_selection

        over = _MAX_SELECTED_ROWS + 1
        big = empty_table(over).update("X = i")

        with self.assertRaises(ValueError) as cm:
            _resolve_selection([{"start_row": 0, "end_row": over - 1}], big)

        message = str(cm.exception)
        self.assertIn(str(over), message)
        self.assertIn(str(_MAX_SELECTED_ROWS), message)

    def test_selection_at_max_rows_succeeds(self):
        from deephaven import empty_table
        from deephaven.ui.components.table import _MAX_SELECTED_ROWS, _resolve_selection

        big = empty_table(_MAX_SELECTED_ROWS).update("X = i")

        result = _resolve_selection(
            [{"start_row": 0, "end_row": _MAX_SELECTED_ROWS - 1}], big
        )

        self.assertEqual(result.size, _MAX_SELECTED_ROWS)

    def test_selection_over_max_rows_raises_before_slicing(self):
        from deephaven.ui.components.table import _MAX_SELECTED_ROWS, _resolve_selection

        tbl = Mock()

        with self.assertRaises(ValueError) as cm:
            _resolve_selection([{"start_row": 0, "end_row": _MAX_SELECTED_ROWS}], tbl)

        self.assertIn(str(_MAX_SELECTED_ROWS + 1), str(cm.exception))
        tbl.slice.assert_not_called()

    def test_selection_over_max_ranges_raises_before_slicing(self):
        from deephaven.ui.components.table import (
            _MAX_SELECTED_RANGES,
            _resolve_selection,
        )

        over = _MAX_SELECTED_RANGES + 1
        tbl = Mock()

        with self.assertRaises(ValueError) as cm:
            _resolve_selection(
                [{"start_row": 2 * i, "end_row": 2 * i} for i in range(over)], tbl
            )

        message = str(cm.exception)
        self.assertIn(str(over), message)
        self.assertIn(str(_MAX_SELECTED_RANGES), message)
        tbl.slice.assert_not_called()

    def test_selection_at_max_ranges_succeeds(self):
        from deephaven import empty_table
        from deephaven.ui.components.table import (
            _MAX_SELECTED_RANGES,
            _resolve_selection,
        )

        big = empty_table(2 * _MAX_SELECTED_RANGES).update("X = i")

        result = _resolve_selection(
            [
                {"start_row": 2 * i, "end_row": 2 * i}
                for i in range(_MAX_SELECTED_RANGES)
            ],
            big,
        )

        self.assertEqual(result.size, _MAX_SELECTED_RANGES)

    def test_too_large_keys_marker_raises(self):
        from deephaven.ui.components.table import _add_selected_rows

        data = _add_selected_rows(
            {"selected_keys": {"too_large": True, "count": 50000}}, self.source
        )

        with self.assertRaises(ValueError) as cm:
            data["selected_rows"]

        self.assertIn("50000", str(cm.exception))

    def test_rollup_table_raises_value_error(self):
        from deephaven import agg
        from deephaven.ui.components.table import _add_selected_rows

        rollup = self.source.rollup(aggs=[agg.sum_("Y")], by=["X"])
        data = _add_selected_rows(
            {
                "_table": rollup,
                "selected_ranges": [{"start_row": 0, "end_row": 0}],
            },
            self.source,
        )

        # A rollup applied in the UI must not surface as an AttributeError on slice.
        with self.assertRaises(ValueError) as cm:
            data["selected_rows"]

        self.assertIn("rollup", str(cm.exception))

    def test_context_menu_data_not_resolved_at_construction(self):
        from deephaven.ui.components.table import _ContextMenuData

        resolver = Mock()
        _ContextMenuData({"value": 1}, resolver)

        resolver.assert_not_called()

    def test_context_menu_data_resolves_once_and_caches(self):
        from deephaven.ui.components.table import _ContextMenuData

        resolver = Mock(return_value="resolved")
        data = _ContextMenuData({"value": 1}, resolver)

        self.assertEqual(data["selected_rows"], "resolved")
        self.assertEqual(data["selected_rows"], "resolved")
        self.assertEqual(data.get("selected_rows"), "resolved")

        resolver.assert_called_once()

    def test_context_menu_data_contains_does_not_resolve(self):
        from deephaven.ui.components.table import _ContextMenuData

        resolver = Mock(return_value="resolved")
        data = _ContextMenuData({"value": 1}, resolver)

        self.assertIn("selected_rows", data)
        resolver.assert_not_called()

        self.assertEqual(data.get("selected_rows"), "resolved")
        resolver.assert_called_once()

    def test_context_menu_data_keys_omit_selection_until_accessed(self):
        from deephaven.ui.components.table import _ContextMenuData

        resolver = Mock(return_value="resolved")
        data = _ContextMenuData({"value": 1}, resolver)

        # Documents the caveat: listing keys would force the resolution the
        # class exists to avoid.
        self.assertNotIn("selected_rows", list(data.keys()))

        _ = data["selected_rows"]
        self.assertIn("selected_rows", list(data.keys()))

    def test_context_menu_data_pop_and_copy_resolve(self):
        from deephaven.ui.components.table import _ContextMenuData

        # A dict subclass bypasses __getitem__ for these, raising KeyError.
        data = _ContextMenuData({"value": 1}, Mock(return_value="resolved"))
        self.assertEqual(data.copy()["selected_rows"], "resolved")

        data = _ContextMenuData({"value": 1}, Mock(return_value="resolved"))
        self.assertEqual(data.pop("selected_rows"), "resolved")

    def test_context_menu_data_merge_operator(self):
        from deephaven.ui.components.table import _ContextMenuData

        data = _ContextMenuData({"value": 1}, Mock(return_value="resolved"))

        merged = data | {"extra": 2}

        self.assertEqual(merged["value"], 1)
        self.assertEqual(merged["extra"], 2)

    def test_context_menu_action_data_is_dict(self):
        import json
        from deephaven.ui.components.table import _wrap_context_menu_item

        # Documented as a dict, so user actions may type-check or serialize it.
        captured: list = []
        wrapped = _wrap_context_menu_item(
            {"title": "Act", "action": captured.append}, self.source
        )

        wrapped["action"]({"value": 1, "selected_ranges": []})
        data = captured[0]

        self.assertIsInstance(data, dict)
        # Serializing must not resolve selected_rows, which is not JSON serializable.
        self.assertEqual(json.loads(json.dumps(data)), {"value": 1})

    def test_oversized_selection_ignored_by_callback(self):
        from deephaven import empty_table
        from deephaven.ui.components.table import (
            _MAX_SELECTED_ROWS,
            _add_selected_rows,
        )

        over = _MAX_SELECTED_ROWS + 1
        big = empty_table(over).update("X = i")

        data = _add_selected_rows(
            {
                "_table": big,
                "value": 7,
                "selected_ranges": [{"start_row": 0, "end_row": over - 1}],
            },
            self.source,
        )

        # A callback that never touches selected_rows must not trip the size guard.
        self.assertEqual(data["value"], 7)

    def test_wrap_action_item_receives_selected_rows(self):
        from deephaven.ui.components.table import _wrap_context_menu_item

        captured: list = []
        wrapped = _wrap_context_menu_item(
            {"title": "Act", "action": captured.append}, self.source
        )

        wrapped["action"]({"selected_ranges": [{"start_row": 1, "end_row": 2}]})

        self.assertEqual(self._column_values(captured[0]["selected_rows"]), [1, 2])

    def test_wrap_submenu_actions_recursively(self):
        from deephaven.ui.components.table import _wrap_context_menu_item

        captured: list = []
        wrapped = _wrap_context_menu_item(
            {
                "title": "Menu",
                "actions": [{"title": "Nested", "action": captured.append}],
            },
            self.source,
        )

        wrapped["actions"][0]["action"](
            {"selected_ranges": [{"start_row": 0, "end_row": 0}]}
        )

        self.assertEqual(self._column_values(captured[0]["selected_rows"]), [0])

    def test_wrap_dynamic_generator_and_its_items(self):
        from deephaven.ui.components.table import _wrap_context_menu_item

        captured: list = []

        def generator(data):
            captured.append(data)
            return [{"title": "Dyn", "action": captured.append}]

        wrapped = _wrap_context_menu_item(generator, self.source)

        items = wrapped({"selected_ranges": [{"start_row": 3, "end_row": 3}]})
        self.assertEqual(self._column_values(captured[0]["selected_rows"]), [3])

        items[0]["action"]({"selected_ranges": [{"start_row": 4, "end_row": 4}]})
        self.assertEqual(self._column_values(captured[1]["selected_rows"]), [4])

    def test_visible_columns_applied_as_view(self):
        from deephaven.ui.components.table import _add_selected_rows

        data = _add_selected_rows(
            {
                "_visible_columns": ["Y"],
                "selected_ranges": [{"start_row": 0, "end_row": 1}],
            },
            self.source,
        )

        result = data["selected_rows"]

        self.assertEqual([c.name for c in result.columns], ["Y"])
        self.assertEqual(self._column_values(result, "Y"), [0, 2])

    def test_rollup_table_context_menu_wrapped(self):
        import deephaven.ui as ui
        from deephaven import agg

        captured: list = []

        rollup = self.source.rollup(aggs=[agg.sum_("Y")], by=["X"])
        t = ui.table(rollup, context_menu={"title": "Act", "action": captured.append})

        # Wrapped even though the source is hierarchical, so the callback sees a
        # clean payload and a clear error rather than the raw internal fields.
        t.render()["contextMenu"][0]["action"]({"selected_ranges": []})
        data = captured[0]

        self.assertNotIn("selected_ranges", data)
        with self.assertRaises(ValueError) as cm:
            data["selected_rows"]
        self.assertIn("rollup", str(cm.exception))

    def test_uri_table_context_menu_wrapped(self):
        import deephaven.ui as ui

        captured: list = []

        # A URI source resolves to a UriElement, not a Table; the model table the
        # client injects is what the selection actually resolves against.
        t = ui.table(
            "dh+plain://host/scope/t",
            context_menu={"title": "Act", "action": captured.append},
        )

        t.render()["contextMenu"][0]["action"](
            {"_table": self.source, "selected_ranges": [{"start_row": 1, "end_row": 2}]}
        )

        self.assertEqual(self._column_values(captured[0]["selected_rows"]), [1, 2])
