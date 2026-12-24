from __future__ import annotations

from typing import Any, Dict, Literal, Optional

from deephaven.table import Table

RowModel = Literal["server_side", "viewport"]
"""The AG Grid row model used to load data from the table."""


class AgGrid:
    """
    AgGrid class for plugin registration
    """

    _table: Table
    _column_defs: Dict[str, Dict[str, Any]]
    _row_model: RowModel

    def __init__(
        self,
        table: Table,
        column_defs: Optional[Dict[str, Dict[str, Any]]] = None,
        row_model: RowModel = "server_side",
    ):
        """
        Create a new AgGrid.

        Args:
            table: The table to display in the grid
            column_defs: Optional map from column name to a partial AG Grid column definition.
                The provided properties are merged on top of the column definitions generated
                from the table schema on the client.
                For example, to make the filter for a column case sensitive:
                ``column_defs={"Column_X": {"filterParams": {"caseSensitive": True}}}``
            row_model: The AG Grid row model to load data with. ``"server_side"`` (the default) uses
                the Server-Side Row Model, which supports row grouping and only streams updates for
                the rows in view. ``"viewport"`` uses the Viewport Row Model.
        """
        if row_model not in ("server_side", "viewport"):
            raise ValueError(
                f"Invalid row_model {row_model!r}, expected 'server_side' or 'viewport'"
            )
        self._table = table
        self._column_defs = column_defs if column_defs is not None else {}
        self._row_model = row_model

    @property
    def table(self) -> Table:
        """
        Returns the table for the AgGrid

        Returns:
            The table for the AgGrid
        """
        return self._table

    @property
    def column_defs(self) -> Dict[str, Dict[str, Any]]:
        """
        Returns the column definition overrides for the AgGrid

        Returns:
            Map from column name to a partial AG Grid column definition
        """
        return self._column_defs

    @property
    def row_model(self) -> RowModel:
        """
        Returns the AG Grid row model used to load data from the table

        Returns:
            The row model, either "server_side" or "viewport"
        """
        return self._row_model
