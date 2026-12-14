import threading
from typing import Any

from deephaven import time_table, ui

# Fixtures for verifying that tables built by a component are released when it unmounts.
# Built tables are keyed by the `run` query param so parallel browser projects don't interfere.

_unmount_liveness_runs: dict[str, list] = {}
_unmount_liveness_lock = threading.Lock()


def _get_unmount_liveness_built(run_id: str | None) -> list:
    with _unmount_liveness_lock:
        return _unmount_liveness_runs.setdefault(run_id or "", [])


def _is_alive(j_table: Any) -> bool:
    if j_table.tryRetainReference():
        j_table.dropReference()
        return True
    return False


def _unmount_liveness_status(built: list) -> str:
    alive = sum(_is_alive(j_table) for j_table in built)
    return f"Built: {len(built)}, Alive: {alive}"


@ui.component
def ui_unmount_liveness_child(built: list):
    def make_table():
        t = time_table("PT1s")
        built.append(t.j_table)
        return t

    t = ui.use_memo(make_table, [])
    return ui.table(t)


@ui.component
def ui_unmount_liveness_component():
    built = _get_unmount_liveness_built(ui.use_query_param("run"))
    shown, set_shown = ui.use_state(False)
    status, set_status = ui.use_state("Not checked")

    return ui.panel(
        ui.flex(
            ui.button(
                "Unmount" if shown else "Mount",
                on_press=lambda _: set_shown(not shown),
            ),
            ui.button(
                "Check",
                on_press=lambda _: set_status(_unmount_liveness_status(built)),
            ),
            ui.text(status),
            ui_unmount_liveness_child(built) if shown else ui.text("Unmounted"),
            direction="column",
        ),
        title="Unmount Liveness",
    )


@ui.component
def ui_unmount_liveness_status_component():
    built = _get_unmount_liveness_built(ui.use_query_param("run"))
    status, set_status = ui.use_state("Not checked")

    return ui.panel(
        ui.button(
            "Check",
            on_press=lambda _: set_status(_unmount_liveness_status(built)),
        ),
        ui.text(status),
        title="Unmount Liveness Status",
    )


ui_unmount_liveness = ui_unmount_liveness_component()
ui_unmount_liveness_status = ui_unmount_liveness_status_component()
