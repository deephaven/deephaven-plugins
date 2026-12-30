import { type ColDef } from 'ag-grid-community';
import { type CustomCellRendererProps } from 'ag-grid-react';
import { type ExpandableDatasource, TreeCellRenderer } from '../renderers';
import {
  getTreeGroupName,
  TREE_NODE_KEY,
  type TreeNode,
} from './AgGridTableUtils';

/**
 * Column ID of the column showing the tree of a tree or pivot table with the Server-Side Row Model.
 * Deephaven column names are Java identifiers, so the hyphen keeps it from colliding with a table column.
 */
export const TREE_COLUMN_ID = 'dh-tree';

export function getAutoGroupColumnDef(
  datasource: ExpandableDatasource
): ColDef {
  const treeCellRenderer = function customTreeCellRenderer(
    props: CustomCellRendererProps
  ): JSX.Element {
    return (
      <TreeCellRenderer
        // eslint-disable-next-line react/jsx-props-no-spreading
        {...props}
        datasource={datasource}
      />
    );
  };
  return {
    cellRenderer: treeCellRenderer,
  };
}

/**
 * Get the column showing the tree of a tree or pivot table, for use with the Server-Side Row Model.
 * The rows are already grouped by the server, so AG Grid's own group column isn't used.
 * The renderer gets the datasource to expand rows with from the grid context.
 * @param groupColumns Names of the grouped columns, from the top level down
 * @returns The tree column definition
 */
export function getTreeColumnDef(groupColumns: string[]): ColDef {
  return {
    colId: TREE_COLUMN_ID,
    headerName: 'Group',
    // Same width as AG Grid's own group column
    width: 200,
    cellRenderer: TreeCellRenderer,
    cellRendererParams: { groupColumns },
    sortable: false,
    filter: false,
    enableRowGroup: false,
    enableValue: false,
    suppressMovable: true,
    lockPosition: 'left',
    // AG Grid only refreshes a cell when its value changes, so the value includes the tree state
    valueGetter: ({ data }) => {
      const treeNode: TreeNode | undefined = data?.[TREE_NODE_KEY];
      if (treeNode == null) {
        return null;
      }
      const { depth, hasChildren, isExpanded } = treeNode;
      const groupName = getTreeGroupName(data, groupColumns);
      return `${depth}/${hasChildren}/${isExpanded}/${groupName}`;
    },
    // Export and copy the group name rather than the tree state
    valueFormatter: ({ data }) => {
      const groupName = getTreeGroupName(data, groupColumns);
      return groupName == null ? '' : String(groupName);
    },
  };
}

export default {
  getAutoGroupColumnDef,
  getTreeColumnDef,
};
