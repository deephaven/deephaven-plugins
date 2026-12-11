from deephaven import empty_table
from deephaven.ag_grid import AgGrid

ag_random = AgGrid(empty_table(100).update(["X=i", "Y=i*i", "Sin=Math.sin(i)"]))

from deephaven import agg
from deephaven.ag_grid import AgGrid

source = empty_table(100).update(
    [
        "Group = i % 5",
        "Subgroup = i % 3",
        "Value = i * 10",
    ]
)

agg_list = [agg.avg(cols="AvgValue=Value"), agg.std(cols="StdValue=Value")]
by_list = ["Group", "Subgroup"]

rollup = source.rollup(aggs=agg_list, by=by_list)
ag_rollup = AgGrid(rollup)

from deephaven import new_table
from deephaven.column import string_col
from deephaven.ag_grid import AgGrid

foo_bar_table = new_table(
    [
        string_col("Foo_Bar", ["Foo"]),
        string_col("FooBar", ["Bar"]),
    ]
)

ag_foo_bar = AgGrid(foo_bar_table)

mixed_case_table = new_table(
    [
        string_col("Fruit", ["Apple", "apple", "APPLE", "Banana", "banana"]),
    ]
)

ag_mixed_case = AgGrid(mixed_case_table)

ag_case_sensitive = AgGrid(
    mixed_case_table,
    column_defs={"Fruit": {"filterParams": {"caseSensitive": True}}},
)

ag_random_viewport = AgGrid(
    empty_table(100).update(["X=i", "Y=i*i", "Sin=Math.sin(i)"]),
    row_model="viewport",
)

ag_grouping = AgGrid(empty_table(100).update(["Sym=`S` + (i % 3)", "Val=i"]))
