import React, { useCallback } from 'react';
import classNames from 'classnames';
import { type CustomCellRendererProps } from 'ag-grid-react';
import {
  getTreeGroupName,
  TREE_NODE_KEY,
  type TreeNode,
} from '../utils/AgGridTableUtils';

/** A datasource that can expand and collapse rows of a tree or pivot table */
export interface ExpandableDatasource {
  setExpanded: (row: number, isExpanded: boolean) => void;
}

/** Grid context used by the tree cell renderer */
export type TreeCellRendererContext = {
  datasource?: ExpandableDatasource;
};

export type TreeCellRendererProps = CustomCellRendererProps & {
  /** Datasource to expand rows with. Defaults to the `datasource` in the grid context. */
  datasource?: ExpandableDatasource;

  /**
   * Names of the grouped columns, from the top level down. Defaults to the grid's row group columns.
   */
  groupColumns?: string[];
};

export function TreeCellRenderer(props: TreeCellRendererProps): JSX.Element {
  const {
    node,
    api,
    context,
    datasource: datasourceProp,
    groupColumns,
  } = props;
  const datasource =
    datasourceProp ?? (context as TreeCellRendererContext)?.datasource;
  const { data } = node;
  const treeNode: TreeNode | undefined = data?.[TREE_NODE_KEY];
  const { hasChildren = false, depth = 0, isExpanded = false } = treeNode ?? {};

  const handleClick = useCallback(() => {
    if (treeNode != null) {
      datasource?.setExpanded(treeNode.index, !treeNode.isExpanded);
    }
  }, [datasource, treeNode]);

  const groupName = getTreeGroupName(
    data,
    groupColumns ?? api.getRowGroupColumns().map(column => column.getId())
  );

  // This mimics the structure of the default AG Grid group cell renderer... wish we could just provide the groups/depth information to AG Grid directly, but this seems to be the only way.
  const indentLevel = Math.max(0, depth - 1);
  return (
    <span
      className={classNames(
        'ag-cell-wrapper',
        { 'ag-cell-expandable': hasChildren },
        hasChildren ? 'ag-row-group' : 'ag-row-group-leaf-indent'
      )}
      style={{ '--ag-indentation-level': indentLevel } as React.CSSProperties}
    >
      {hasChildren && (
        <>
          <span
            className={classNames('ag-group-expanded', {
              'ag-hidden': !isExpanded,
            })}
          >
            <span
              className="ag-icon ag-icon-tree-open"
              role="presentation"
              onClick={handleClick}
            />
          </span>
          <span
            className={classNames('ag-group-contracted', {
              'ag-hidden': isExpanded,
            })}
          >
            <span
              className="ag-icon ag-icon-tree-closed"
              role="presentation"
              onClick={handleClick}
            />
          </span>
        </>
      )}
      <span className="ag-group-value">{groupName as React.ReactNode}</span>
    </span>
  );
}

export default TreeCellRenderer;
