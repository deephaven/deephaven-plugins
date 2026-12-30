import { type ValueFormatterParams } from 'ag-grid-community';
import { getTreeColumnDef } from './AgGridRenderUtils';
import { TREE_NODE_KEY } from './AgGridTableUtils';

describe('getTreeColumnDef', () => {
  it('exports the group name rather than the tree state', () => {
    const { valueFormatter } = getTreeColumnDef(['Group']);
    const data = {
      Group: 'S0',
      [TREE_NODE_KEY]: {
        depth: 2,
        hasChildren: true,
        isExpanded: false,
        index: 1,
      },
    };

    expect(
      (valueFormatter as (params: ValueFormatterParams) => string)({
        data,
      } as ValueFormatterParams)
    ).toBe('S0');
  });
});
