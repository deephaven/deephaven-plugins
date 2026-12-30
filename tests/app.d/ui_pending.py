from deephaven import empty_table, ui
import time

# Long enough for the test to see the pending state. Handlers for every widget on the server share one thread,
# so keep it short: each sleep also delays other tests' widgets.
PENDING_SECONDS = 1

_ui_pending_items = ["Apple", "Banana", "Cherry"]
_ui_pending_table = empty_table(5).update(["Id = 1000 + i"])


def _ui_pending_slow(*_):
    time.sleep(PENDING_SECONDS)


@ui.component
def ui_pending_component():
    """Every component that shows a pending state, each with a slow handler.

    Uncontrolled so the user's change stays shown without any state round trip.
    """
    items = [ui.item(i, key=i) for i in _ui_pending_items]
    slow = _ui_pending_slow
    return ui.flex(
        ui.button("Button", on_press=slow),
        ui.action_button("Action button", on_press=slow),
        ui.action_button("Quiet action button", is_quiet=True, on_press=slow),
        ui.toggle_button("Toggle button", on_change=slow),
        ui.logic_button("Logic button", variant="and", on_press=slow),
        ui.link("Link", on_press=slow),
        ui.text_field(label="Text field", on_change=slow),
        ui.text_area(label="Text area", on_change=slow),
        ui.number_field(label="Number field", on_change=slow),
        ui.search_field(label="Search field", on_submit=slow),
        ui.date_field(label="Date field", default_value="2026-12-15", on_change=slow),
        ui.time_field(label="Time field", default_value="09:30:00", on_change=slow),
        ui.date_picker(label="Date picker", default_value="2026-12-15", on_change=slow),
        ui.date_range_picker(
            label="Date range picker",
            default_value={"start": "2026-12-01", "end": "2026-12-15"},
            on_change=slow,
        ),
        ui.picker(*items, label="Picker", on_change=slow),
        ui.picker(*items, label="Quiet picker", is_quiet=True, on_change=slow),
        ui.combo_box(*items, label="Combo box", on_change=slow),
        ui.multi_select(*items, label="Multi select", on_change=slow),
        ui.radio_group(
            *[ui.radio(i, value=i) for i in _ui_pending_items],
            label="Radio group",
            on_change=slow,
        ),
        ui.radio_group(
            ui.radio("Focus radio", value="focus", on_focus=slow),
            label="Radio",
        ),
        ui.checkbox("Checkbox", on_change=slow),
        ui.checkbox_group(
            *[ui.checkbox(f"Group {i}", value=i) for i in _ui_pending_items],
            label="Checkbox group",
            on_change=slow,
        ),
        ui.table(_ui_pending_table, on_row_double_press=slow, height="size-2000"),
        direction="column",
        gap="size-150",
    )


ui_pending = ui_pending_component()
