import type { dh as DhType } from '@deephaven/jsapi-types';
import {
  type GridApi,
  type IRowNode,
  type IServerSideGetRowsParams,
  type IServerSideGetRowsRequest,
  type ViewRow,
  type ViewSubscriptionParams,
} from 'ag-grid-community';
import { TREE_COLUMN_ID } from '../utils/AgGridRenderUtils';
import { LongAggregateValue, NULL_GROUP_KEY } from '../utils/AgGridGroupValues';
import { type SingleRowData } from '../utils/AgGridTableUtils';
import {
  DeephavenServerSideDatasource,
  GROUP_VALUE_KEY,
  ROW_ID_KEY,
  ROW_POSITION_KEY,
} from './DeephavenServerSideDatasource';

jest.mock('../utils/AgGridFilterUtils', () => {
  const mock = {
    getFilterFromModel: jest.fn(() => []),
    getGroupValueFilter: jest.fn(
      (_: unknown, column: { name: string }, value: unknown) =>
        `${column.name}=${value}`
    ),
  };
  return { __esModule: true, default: mock, AgGridFilterUtils: mock };
});

type Row = SingleRowData;

class MockTotalsTableConfig {
  groupBy: string[] = [];

  defaultOperation = '';

  operationMap: Record<string, string[]> = {};
}

const dh = {
  Table: { EVENT_UPDATED: 'updated', EVENT_SIZECHANGED: 'sizechanged' },
  RangeSet: {
    ofRange: (first: number, last: number) => ({ first, last }),
  },
  TotalsTableConfig: MockTotalsTableConfig,
  AggregationOperation: { SUM: 'Sum', SKIP: 'Skip' },
} as unknown as typeof DhType;

function createColumn(name: string) {
  return {
    name,
    type: 'java.lang.String',
    sort: () => ({ asc: () => `${name} asc`, desc: () => `${name} desc` }),
  };
}

type MockColumn = ReturnType<typeof createColumn>;

interface MockTable {
  rows: Row[];
  size: number;
  columns: MockColumn[];
  /** Copies made of this table */
  copies: MockTable[];
  findColumn: (name: string) => MockColumn;
  applyFilter: jest.Mock;
  applySort: jest.Mock;
  close: jest.Mock;
  copy: jest.Mock<Promise<MockTable>, []>;
  getTotalsTable: jest.Mock<Promise<MockTable>, [MockTotalsTableConfig]>;
  selectDistinct: jest.Mock<Promise<MockTable>, []>;
  createSnapshot: jest.Mock;
  subscription: {
    addEventListener: jest.Mock;
    update: jest.Mock;
    close: jest.Mock;
  };
  createViewportSubscription: jest.Mock;
  addEventListener: jest.Mock;
  /** Send streamed rows from the viewport subscription */
  sendViewportRows: (offset: number, rows: Row[]) => void;
  setSize: (size: number) => void;
}

/**
 * Create a mock table with the given rows. Derived tables are created with `derive`,
 * which defaults to a copy of the same rows.
 */
function createTable(
  rows: Row[],
  columnNames: string[],
  derive: {
    totals?: (config: MockTotalsTableConfig) => MockTable;
    distinct?: () => MockTable;
  } = {}
): MockTable {
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const subscriptionListeners: Record<string, (event: unknown) => void> = {};
  const columns = columnNames.map(createColumn);
  const table: MockTable = {
    rows,
    size: rows.length,
    columns,
    copies: [],
    findColumn: (name: string) => {
      const column = columns.find(c => c.name === name);
      if (column == null) throw new Error(`No column ${name}`);
      return column;
    },
    applyFilter: jest.fn(),
    applySort: jest.fn(),
    close: jest.fn(),
    copy: jest.fn(async () => {
      const copy = createTable(table.rows, columnNames, derive);
      table.copies.push(copy);
      return copy;
    }),
    getTotalsTable: jest.fn(async (config: MockTotalsTableConfig) => {
      if (derive.totals == null) throw new Error('No totals table');
      return derive.totals(config);
    }),
    selectDistinct: jest.fn(async () => {
      if (derive.distinct == null) throw new Error('No distinct table');
      return derive.distinct();
    }),
    createSnapshot: jest.fn(
      async ({ rows: { first, last } }: { rows: DhType.SimpleRange }) => ({
        rows: table.rows
          .slice(first, last + 1)
          .map(row => ({ get: (c: { name: string }) => row[c.name] })),
      })
    ),
    subscription: {
      addEventListener: jest.fn(
        (name: string, fn: (event: unknown) => void) => {
          subscriptionListeners[name] = fn;
          return jest.fn();
        }
      ),
      update: jest.fn(),
      close: jest.fn(),
    },
    createViewportSubscription: jest.fn(() => table.subscription),
    addEventListener: jest.fn((name: string, fn: (event: unknown) => void) => {
      listeners[name] = [...(listeners[name] ?? []), fn];
      return jest.fn();
    }),
    sendViewportRows(offset: number, newRows: Row[]) {
      subscriptionListeners.updated?.({
        detail: {
          offset,
          rows: newRows.map(row => ({
            get: (c: { name: string }) => row[c.name],
          })),
        },
      });
    },
    setSize(size: number) {
      table.size = size;
      listeners.sizechanged?.forEach(fn => fn({}));
    },
  };
  return table;
}

function createGridApi() {
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const nodes = new Map<string, { data: Row }>();
  return {
    nodes,
    isDestroyed: () => false,
    addEventListener: jest.fn((name: string, fn: (event: unknown) => void) => {
      listeners[name] = [...(listeners[name] ?? []), fn];
    }),
    removeEventListener: jest.fn(),
    getColumnDef: jest.fn(),
    getRowNode: jest.fn((id: string) => nodes.get(id)),
    getRowGroupColumns: jest.fn((): { getColId: () => string }[] => []),
    getValueColumns: jest.fn((): { getColId: () => string }[] => []),
    removeRowGroupColumns: jest.fn(),
    removeValueColumns: jest.fn(),
    getPivotResultColumns: jest.fn(() => null),
    setPivotResultColumns: jest.fn(),
    autoSizeColumns: jest.fn(),
    applyServerSideTransactionAsync: jest.fn(),
    refreshServerSide: jest.fn(),
    fireEvent(name: string, event: unknown) {
      listeners[name]?.forEach(fn => fn(event));
    },
  };
}

type MockGridApi = ReturnType<typeof createGridApi>;

const ROOT_NODE = { level: -1, parent: null } as unknown as IRowNode;

/** Create a top level group node, as loaded by the datasource */
function createGroupNode(value: string | null): IRowNode {
  return {
    id: JSON.stringify([value == null ? 'g:null' : `g:v:${value}`]),
    level: 0,
    data: { Sym: value ?? '', [GROUP_VALUE_KEY]: value },
    parent: ROOT_NODE,
  } as unknown as IRowNode;
}

function makeRequest(
  request: Partial<IServerSideGetRowsRequest> = {}
): IServerSideGetRowsRequest {
  return {
    startRow: 0,
    endRow: 100,
    rowGroupCols: [],
    valueCols: [],
    pivotCols: [],
    pivotMode: false,
    groupKeys: [],
    filterModel: {},
    sortModel: [],
    ...request,
  };
}

/** Call getRows and wait for it to succeed or fail */
async function getRows(
  datasource: DeephavenServerSideDatasource,
  api: MockGridApi,
  request: IServerSideGetRowsRequest,
  parentNode: IRowNode = ROOT_NODE
): Promise<{ rowData: Row[]; rowCount: number }> {
  return new Promise((resolve, reject) => {
    datasource.getRows({
      api: api as unknown as GridApi,
      request,
      parentNode,
      success: resolve,
      fail: () => reject(new Error('getRows failed')),
    } as unknown as IServerSideGetRowsParams);
  });
}

/** Load rows into the mock grid and subscribe them, as AG Grid would */
async function loadAndSubscribe(
  datasource: DeephavenServerSideDatasource,
  api: MockGridApi,
  request: IServerSideGetRowsRequest,
  parentNode: IRowNode = ROOT_NODE
): Promise<Row[]> {
  const { rowData } = await getRows(datasource, api, request, parentNode);
  rowData.forEach(data => api.nodes.set(data[ROW_ID_KEY] as string, { data }));
  datasource.viewSubscription.subscribeRows(
    rowData.map(
      data =>
        ({
          id: data[ROW_ID_KEY],
          parentKeys: request.groupKeys,
          level: request.groupKeys.length,
          type: 'leaf',
          data,
        }) as ViewRow
    ),
    { api } as unknown as ViewSubscriptionParams
  );
  // Let the store resolve and the refresh timeouts run
  await new Promise(resolve => {
    setTimeout(resolve, 0);
  });
  return rowData;
}

const groupedRequest = makeRequest({
  rowGroupCols: [{ id: 'Sym', displayName: 'Sym', field: 'Sym' }],
  valueCols: [{ id: 'X', displayName: 'X', field: 'X', aggFunc: 'sum' }],
});

describe('DeephavenServerSideDatasource', () => {
  let api: MockGridApi;

  beforeEach(() => {
    api = createGridApi();
  });

  it('loads rows from a sorted copy of the table', async () => {
    const table = createTable([{ X: 1 }, { X: 2 }, { X: 3 }], ['X']);
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );

    const result = await getRows(
      datasource,
      api,
      makeRequest({ sortModel: [{ colId: 'X', sort: 'desc' }] })
    );

    const [copy] = table.copies;
    expect(copy.applySort).toHaveBeenCalledWith(['X desc']);
    expect(table.applySort).not.toHaveBeenCalled();
    expect(result.rowCount).toBe(3);
    expect(result.rowData[1]).toEqual({
      X: 2,
      [ROW_ID_KEY]: '["1:1"]',
      [ROW_POSITION_KEY]: 1,
    });
  });

  it('keeps the values of columns named like the old metadata keys', async () => {
    const columnNames = [
      '__dhRowId__',
      '__dhRowPosition__',
      '__dhGroupValue__',
    ];
    const table = createTable(
      [Object.fromEntries(columnNames.map(name => [name, `${name} value`]))],
      columnNames
    );
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );

    const { rowData } = await getRows(datasource, api, makeRequest());

    columnNames.forEach(name => {
      expect(rowData[0][name]).toBe(`${name} value`);
    });
    expect(rowData[0][ROW_ID_KEY]).toBe('["1:0"]');
    expect(rowData[0][ROW_POSITION_KEY]).toBe(0);
  });

  it('loads group rows from a totals table of the grouped column', async () => {
    const totals = createTable(
      [
        { Sym: 'A', X: 3 },
        { Sym: 'B', X: 4 },
      ],
      ['Sym', 'X']
    );
    const table = createTable([], ['Sym', 'X'], { totals: () => totals });
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );

    const { rowData } = await getRows(datasource, api, groupedRequest);

    const [copy] = table.copies;
    const config = copy.getTotalsTable.mock.calls[0][0];
    expect(config.groupBy).toEqual(['Sym']);
    expect(config.operationMap).toEqual({ X: ['Sum'] });
    expect(rowData.map(row => row[ROW_ID_KEY])).toEqual([
      '["g:v:A"]',
      '["g:v:B"]',
    ]);
  });

  it('wraps long aggregates so AG Grid formats them without losing precision', async () => {
    const sum = {
      asNumber: () => 9007199254740992,
      toString: () => '9007199254740993',
    };
    const totals = createTable([{ Sym: 'A', X: sum }], ['Sym', 'X']);
    const table = createTable([], ['Sym', 'X'], { totals: () => totals });
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );

    const { rowData } = await getRows(datasource, api, groupedRequest);

    const value = rowData[0].X as LongAggregateValue;
    expect(value).toBeInstanceOf(LongAggregateValue);
    // AG Grid passes `value` to the formatter
    expect(value.value).toBe(sum);
    expect(String(value)).toBe('9007199254740993');
    expect(Number(value) > 0).toBe(true);
  });

  it('loads group rows from the distinct values when nothing is aggregated', async () => {
    const distinct = createTable([{ Sym: 'A' }], ['Sym']);
    const table = createTable([], ['Sym', 'X'], { distinct: () => distinct });
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );

    const { rowData } = await getRows(
      datasource,
      api,
      makeRequest({ rowGroupCols: groupedRequest.rowGroupCols })
    );

    expect(table.copies[0].getTotalsTable).not.toHaveBeenCalled();
    expect(rowData).toEqual([
      {
        Sym: 'A',
        [ROW_ID_KEY]: '["g:v:A"]',
        [ROW_POSITION_KEY]: 0,
        [GROUP_VALUE_KEY]: 'A',
      },
    ]);
  });

  it('filters the rows of a group by the values of its groups', async () => {
    const table = createTable([{ Sym: 'A', X: 1 }], ['Sym', 'X']);
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    const groupNode = createGroupNode('A');

    const { rowData } = await getRows(
      datasource,
      api,
      { ...groupedRequest, groupKeys: ['A'] },
      groupNode
    );

    expect(table.copies[0].applyFilter).toHaveBeenCalledWith(['Sym=A']);
    expect(rowData[0][ROW_ID_KEY]).toBe('["g:v:A","1:0"]');
  });

  it('applies streamed rows in view with a transaction', async () => {
    const table = createTable([{ X: 1 }, { X: 2 }], ['X']);
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    await loadAndSubscribe(datasource, api, makeRequest());

    const [copy] = table.copies;
    expect(copy.createViewportSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ rows: { first: 0, last: 1 } })
    );

    copy.sendViewportRows(0, [{ X: 10 }, { X: 20 }]);

    expect(api.applyServerSideTransactionAsync).toHaveBeenCalledWith(
      {
        route: [],
        update: [
          { X: 10, [ROW_ID_KEY]: '["1:0"]', [ROW_POSITION_KEY]: 0 },
          { X: 20, [ROW_ID_KEY]: '["1:1"]', [ROW_POSITION_KEY]: 1 },
        ],
      },
      expect.any(Function)
    );
    expect(api.refreshServerSide).not.toHaveBeenCalled();
  });

  it('refreshes a store when the rows in view move', async () => {
    const totals = createTable(
      [
        { Sym: 'A', X: 3 },
        { Sym: 'B', X: 4 },
      ],
      ['Sym', 'X']
    );
    const table = createTable([], ['Sym', 'X'], { totals: () => totals });
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    await loadAndSubscribe(datasource, api, groupedRequest);

    // A new group was added before A, so the groups in view moved
    totals.sendViewportRows(0, [
      { Sym: '0', X: 1 },
      { Sym: 'A', X: 3 },
    ]);
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });

    expect(api.refreshServerSide).toHaveBeenCalledWith({
      route: [],
      purge: false,
    });
  });

  it('refreshes a store when its size changes', async () => {
    const table = createTable([{ X: 1 }, { X: 2 }], ['X']);
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    await loadAndSubscribe(datasource, api, makeRequest());

    table.copies[0].setSize(3);
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });

    expect(api.refreshServerSide).toHaveBeenCalledWith({
      route: [],
      purge: false,
    });
  });

  it('closes the stores under a group when it collapses', async () => {
    const table = createTable([{ Sym: 'A', X: 1 }], ['Sym', 'X'], {
      totals: () => createTable([{ Sym: 'A', X: 1 }], ['Sym', 'X']),
    });
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    await loadAndSubscribe(datasource, api, groupedRequest);
    await getRows(
      datasource,
      api,
      { ...groupedRequest, groupKeys: ['A'] },
      createGroupNode('A')
    );
    const [rootCopy, childCopy] = table.copies;
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });
    expect(childCopy.close).not.toHaveBeenCalled();

    api.fireEvent('rowGroupOpened', {
      expanded: false,
      node: { id: '["g:v:A"]' },
    });
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });

    expect(childCopy.close).toHaveBeenCalled();
    expect(rootCopy.close).not.toHaveBeenCalled();
  });

  it('recreates the stores when the sort changes', async () => {
    const table = createTable([{ X: 1 }], ['X']);
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    await getRows(datasource, api, makeRequest());
    await getRows(datasource, api, makeRequest());
    expect(table.copies).toHaveLength(1);

    await getRows(
      datasource,
      api,
      makeRequest({ sortModel: [{ colId: 'X', sort: 'asc' }] })
    );

    expect(table.copies).toHaveLength(2);
    expect(table.copies[0].close).toHaveBeenCalled();
  });

  it('gives the rows of a recreated store new IDs, so selection does not move to other rows', async () => {
    const table = createTable([{ X: 1 }, { X: 2 }], ['X']);
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    const first = await getRows(datasource, api, makeRequest());
    const sorted = await getRows(
      datasource,
      api,
      makeRequest({ sortModel: [{ colId: 'X', sort: 'desc' }] })
    );

    expect(first.rowData.map(row => row[ROW_ID_KEY])).toEqual([
      '["1:0"]',
      '["1:1"]',
    ]);
    expect(sorted.rowData.map(row => row[ROW_ID_KEY])).toEqual([
      '["2:0"]',
      '["2:1"]',
    ]);
  });

  it('drops the queued updates and streamed rows of a replaced store', async () => {
    const totals = createTable(
      [
        { Sym: 'A', X: 3 },
        { Sym: 'B', X: 4 },
      ],
      ['Sym', 'X']
    );
    const table = createTable([], ['Sym', 'X'], { totals: () => totals });
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    await loadAndSubscribe(datasource, api, groupedRequest);
    totals.sendViewportRows(0, [
      { Sym: 'A', X: 30 },
      { Sym: 'B', X: 40 },
    ]);
    const [[transaction]] = api.applyServerSideTransactionAsync.mock.calls;
    expect(transaction.update).toHaveLength(2);

    // The filter changes before AG Grid runs the queued transaction
    await getRows(datasource, api, {
      ...groupedRequest,
      filterModel: { X: { filterType: 'number', type: 'equals', filter: 3 } },
    });

    // Group rows keep their IDs in the new store, so the old updates must not apply
    expect(transaction.update).toEqual([]);

    totals.sendViewportRows(0, [{ Sym: 'A', X: 300 }]);
    expect(api.applyServerSideTransactionAsync).toHaveBeenCalledTimes(1);
  });

  it('streams rows far from the rows in view, such as a pinned row, with a separate range', async () => {
    const rows = Array.from({ length: 300 }, (_, i) => ({ X: i }));
    const table = createTable(rows, ['X']);
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    const { rowData } = await getRows(
      datasource,
      api,
      makeRequest({ endRow: 300 })
    );
    rowData.forEach(data =>
      api.nodes.set(data[ROW_ID_KEY] as string, { data })
    );
    const inView = [0, ...Array.from({ length: 10 }, (_, i) => 250 + i)];
    datasource.viewSubscription.subscribeRows(
      inView.map(
        position =>
          ({
            id: rowData[position][ROW_ID_KEY],
            parentKeys: [],
            level: 0,
            type: 'leaf',
            data: rowData[position],
          }) as ViewRow
      ),
      { api } as unknown as ViewSubscriptionParams
    );
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });

    const [copy] = table.copies;
    expect(
      copy.createViewportSubscription.mock.calls.map(
        ([options]) => options.rows
      )
    ).toEqual([
      { first: 0, last: 0 },
      { first: 250, last: 259 },
    ]);
  });

  it('loads a pivot table as one flat store, with the totals row last', async () => {
    let sendSnapshot: (event: unknown) => void = () => undefined;
    const pivotTable = {
      rowSources: [{ name: 'R1' }, { name: 'R2' }],
      columnSources: [{ name: 'C' }],
      valueSources: [{ name: 'V' }],
      setViewport: jest.fn(),
      addEventListener: jest.fn((_: string, fn: (event: unknown) => void) => {
        sendSnapshot = fn;
        return jest.fn();
      }),
    };
    const datasource = new DeephavenServerSideDatasource(
      dh,
      pivotTable as unknown as DhType.Table
    );

    const promise = getRows(datasource, api, makeRequest());
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });
    expect(pivotTable.setViewport).toHaveBeenCalledWith(
      expect.objectContaining({ rows: { first: 0, last: 99 } })
    );

    // Keys and depths that collide if keys are joined with a separator or nulls are dropped
    const rowKeys: [(string | null)[], number][] = [
      // A group named `totals` must not clash with the totals row
      [['totals', null], 1],
      [['A/B', 'C'], 2],
      [['A', 'B/C'], 2],
      [[null, null], 1],
      [[null, null], 2],
      [['A', null], 2],
    ];
    const rows = {
      offset: 0,
      count: rowKeys.length,
      totalCount: rowKeys.length,
      getKeys: (r: number) => rowKeys[r][0],
      getDepth: (r: number) => rowKeys[r][1],
      hasChildren: () => false,
      isExpanded: () => false,
      getTotal: () => 1,
    };
    const columns = {
      offset: 0,
      count: 1,
      getKeys: () => ['C0'],
      hasChildren: () => false,
      getTotal: () => 2,
    };
    sendSnapshot({
      detail: { rows, columns, getValue: () => 3, getGrandTotal: () => 4 },
    });

    const { rowData, rowCount } = await promise;
    expect(rowCount).toBe(rowKeys.length + 1);
    const rowIds = rowData.map(row => row[ROW_ID_KEY]);
    expect(new Set(rowIds).size).toBe(rowIds.length);
    expect(rowIds).toEqual([
      ...rowKeys.map(([keys, depth]) =>
        JSON.stringify([`pivot:${JSON.stringify([depth, ...keys])}`])
      ),
      '["pivotTotals"]',
    ]);
    const [pivotColumns] = api.setPivotResultColumns.mock.calls[0];
    expect(pivotColumns[0].colId).toBe(TREE_COLUMN_ID);
  });

  it('gives null groups a key, and filters their rows by null', async () => {
    const totals = createTable([{ Sym: null, X: 3 }], ['Sym', 'X']);
    const table = createTable([], ['Sym', 'X'], { totals: () => totals });
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );

    const { rowData } = await getRows(datasource, api, groupedRequest);
    expect(rowData[0]).toMatchObject({
      Sym: NULL_GROUP_KEY,
      [GROUP_VALUE_KEY]: null,
      [ROW_ID_KEY]: '["g:null"]',
    });

    // AG Grid's route is the group key, which is also used by an empty string group
    await getRows(
      datasource,
      api,
      { ...groupedRequest, groupKeys: [''] },
      createGroupNode(null)
    );
    expect(table.copies[1].applyFilter).toHaveBeenCalledWith(['Sym=null']);
  });

  it('closes the stores of groups that a refresh removed', async () => {
    const table = createTable([{ Sym: 'A', X: 1 }], ['Sym', 'X'], {
      totals: () => createTable([{ Sym: 'A', X: 1 }], ['Sym', 'X']),
    });
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    await loadAndSubscribe(datasource, api, groupedRequest);
    await getRows(
      datasource,
      api,
      { ...groupedRequest, groupKeys: ['A'] },
      createGroupNode('A')
    );
    const childCopy = table.copies[1];

    // A refresh of the root no longer returns group A
    api.nodes.delete('["g:v:A"]');
    await getRows(datasource, api, groupedRequest);
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });

    expect(childCopy.close).toHaveBeenCalled();
    expect(table.copies[0].close).not.toHaveBeenCalled();
  });

  it('does not close the table it was given', async () => {
    const table = createTable([{ X: 1 }], ['X']);
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    await getRows(datasource, api, makeRequest());

    datasource.destroy();
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });

    expect(table.copies[0].close).toHaveBeenCalled();
    expect(table.close).not.toHaveBeenCalled();
  });

  it('keeps null groups apart from empty string groups in AG Grid routes', () => {
    // AG Grid finds groups by their key with loose equality
    // eslint-disable-next-line eqeqeq
    expect(NULL_GROUP_KEY == ('' as unknown)).toBe(false);
    expect(`${NULL_GROUP_KEY}`).toBe('');
  });

  it('stops listening to the grid when destroyed', async () => {
    const table = createTable([{ X: 1 }], ['X']);
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    await getRows(datasource, api, makeRequest());

    datasource.destroy();

    expect(api.removeEventListener).toHaveBeenCalledWith(
      'rowGroupOpened',
      expect.any(Function)
    );
    expect(api.removeEventListener).toHaveBeenCalledWith(
      'columnGroupOpened',
      expect.any(Function)
    );
  });

  it('does not let a column be both a row group and a value', async () => {
    const table = createTable([{ Sym: 'A' }], ['Sym']);
    const datasource = new DeephavenServerSideDatasource(
      dh,
      table as unknown as DhType.Table
    );
    await getRows(datasource, api, makeRequest());
    const sym = { getColId: () => 'Sym' };
    api.getRowGroupColumns.mockReturnValue([sym]);
    api.getValueColumns.mockReturnValue([sym]);

    // The column that was changed last wins
    api.fireEvent('columnRowGroupChanged', {});
    expect(api.removeValueColumns).toHaveBeenCalledWith([sym]);

    api.fireEvent('columnValueChanged', {});
    expect(api.removeRowGroupColumns).toHaveBeenCalledWith([sym]);
  });
});
