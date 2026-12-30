import type { dh as DhType } from '@deephaven/jsapi-types';
import { type SingleRowData } from '../utils/AgGridTableUtils';
import {
  getRanges,
  type SnapshotTable,
  type StoreListener,
  type ViewportTableAdapter,
  type ViewportUpdate,
} from './ServerSideStore';
import SnapshotStore from './SnapshotStore';
import ViewportStore, {
  getViewportRange,
  MAX_COMBINED_VIEWPORT_SIZE,
} from './ViewportStore';

const dh = {
  Table: { EVENT_UPDATED: 'updated', EVENT_SIZECHANGED: 'sizechanged' },
} as unknown as typeof DhType;

function createListener(): jest.Mocked<StoreListener> {
  return { onData: jest.fn(), onSizeChanged: jest.fn() };
}

function makeRows(offset: number, count: number): SingleRowData[] {
  return Array.from({ length: count }, (_, i) => ({ X: offset + i }));
}

describe('getRanges', () => {
  it('splits positions into ranges at gaps larger than the max gap', () => {
    expect(getRanges([], 2)).toEqual([]);
    expect(getRanges([9, 0, 3, 4, 1], 2)).toEqual([
      { first: 0, last: 4 },
      { first: 9, last: 9 },
    ]);
    expect(getRanges([0, 3, 5], 2)).toEqual([{ first: 0, last: 5 }]);
  });
});

describe('getViewportRange', () => {
  it('covers nearby ranges, or only the largest range when they are far apart', () => {
    expect(getViewportRange([])).toBeNull();
    expect(
      getViewportRange([
        { first: 0, last: 0 },
        { first: 50, last: 60 },
      ])
    ).toEqual({ first: 0, last: 60 });
    const far = MAX_COMBINED_VIEWPORT_SIZE * 2;
    expect(
      getViewportRange([
        { first: 0, last: 0 },
        { first: far, last: far + 30 },
      ])
    ).toEqual({ first: far, last: far + 30 });
  });
});

describe('ViewportStore', () => {
  let setViewport: jest.Mock;
  let sendUpdate: (update: ViewportUpdate) => void;
  let adapter: ViewportTableAdapter;
  let listener: jest.Mocked<StoreListener>;
  let store: ViewportStore;

  beforeEach(() => {
    setViewport = jest.fn();
    adapter = {
      setViewport,
      addUpdateListener: onUpdate => {
        sendUpdate = onUpdate;
        return jest.fn();
      },
    };
    listener = createListener();
    store = new ViewportStore(adapter, listener);
  });

  it('sets the viewport to the requested block and resolves once it is loaded', async () => {
    const promise = store.getRows(0, 100);
    expect(setViewport).toHaveBeenCalledWith({ first: 0, last: 99 });

    sendUpdate({ offset: 0, rows: makeRows(0, 100), rowCount: 250 });

    await expect(promise).resolves.toEqual({
      rowData: makeRows(0, 100),
      rowCount: 250,
    });
    expect(listener.onSizeChanged).toHaveBeenCalledWith(250);
    expect(listener.onData).toHaveBeenCalledWith(0, makeRows(0, 100));
  });

  it('resolves a block past the end of the table with no rows', async () => {
    const first = store.getRows(0, 100);
    sendUpdate({ offset: 0, rows: makeRows(0, 30), rowCount: 30 });
    await expect(first).resolves.toEqual({
      rowData: makeRows(0, 30),
      rowCount: 30,
    });
    await expect(store.getRows(100, 200)).resolves.toEqual({
      rowData: [],
      rowCount: 30,
    });
  });

  it('loads a block from the last update without changing the viewport', async () => {
    const first = store.getRows(0, 100);
    sendUpdate({ offset: 0, rows: makeRows(0, 100), rowCount: 500 });
    await first;
    setViewport.mockClear();

    await expect(store.getRows(50, 100)).resolves.toEqual({
      rowData: makeRows(50, 50),
      rowCount: 500,
    });
    expect(setViewport).not.toHaveBeenCalled();
  });

  it('combines nearby block requests and loads distant ones afterwards', async () => {
    const a = store.getRows(0, 100);
    const b = store.getRows(100, 200);
    const far = store.getRows(
      MAX_COMBINED_VIEWPORT_SIZE * 5,
      MAX_COMBINED_VIEWPORT_SIZE * 5 + 100
    );
    expect(setViewport).toHaveBeenLastCalledWith({ first: 0, last: 199 });

    sendUpdate({ offset: 0, rows: makeRows(0, 200), rowCount: 10000 });
    await expect(Promise.all([a, b])).resolves.toEqual([
      { rowData: makeRows(0, 100), rowCount: 10000 },
      { rowData: makeRows(100, 100), rowCount: 10000 },
    ]);
    const farFirst = MAX_COMBINED_VIEWPORT_SIZE * 5;
    expect(setViewport).toHaveBeenLastCalledWith({
      first: farFirst,
      last: farFirst + 99,
    });

    sendUpdate({
      offset: farFirst,
      rows: makeRows(farFirst, 100),
      rowCount: 10000,
    });
    await expect(far).resolves.toEqual({
      rowData: makeRows(farFirst, 100),
      rowCount: 10000,
    });
  });

  it('returns the viewport to the rows in view once blocks are loaded', async () => {
    const promise = store.getRows(0, 100);
    store.setSubscribedRanges([{ first: 10, last: 40 }]);
    sendUpdate({ offset: 0, rows: makeRows(0, 100), rowCount: 500 });
    await promise;
    expect(setViewport).toHaveBeenLastCalledWith({ first: 10, last: 40 });
  });

  it('rejects pending requests when closed', async () => {
    const promise = store.getRows(0, 100);
    store.close();
    await expect(promise).rejects.toThrow();
  });
});

describe('SnapshotStore', () => {
  function createTable(size: number) {
    const listeners: Record<string, (event: unknown) => void> = {};
    const subscriptionListeners: Record<string, (event: unknown) => void> = {};
    const subscription = {
      addEventListener: jest.fn((name: string, fn: (e: unknown) => void) => {
        subscriptionListeners[name] = fn;
        return jest.fn();
      }),
      update: jest.fn(),
      close: jest.fn(),
    };
    const columns = [{ name: 'X' }] as DhType.Column[];
    const table = {
      size,
      columns,
      createSnapshot: jest.fn(
        async ({
          rows: { first, last },
        }: {
          rows: DhType.SimpleRange;
        }): Promise<{ rows: { get: () => number }[] }> => ({
          rows: Array.from(
            { length: Math.max(0, Math.min(last, table.size - 1) - first + 1) },
            (_, i) => ({ get: () => first + i })
          ),
        })
      ),
      createViewportSubscription: jest.fn(() => subscription),
      addEventListener: jest.fn((name: string, fn: (e: unknown) => void) => {
        listeners[name] = fn;
        return jest.fn();
      }),
      close: jest.fn(),
    };
    return {
      table,
      snapshotTable: table as unknown as SnapshotTable,
      subscription,
      listeners,
      subscriptionListeners,
    };
  }

  const createRow = (
    row: DhType.Row,
    _: DhType.Column[],
    position: number
  ) => ({
    X: row.get({} as DhType.Column),
    position,
  });

  it('loads blocks with snapshots', async () => {
    const { table, snapshotTable } = createTable(150);
    const store = new SnapshotStore(
      dh,
      snapshotTable,
      [],
      createRow,
      createListener()
    );

    const result = await store.getRows(100, 200);

    expect(table.createSnapshot).toHaveBeenCalledWith({
      rows: { first: 100, last: 199 },
      columns: table.columns,
    });
    expect(result.rowCount).toBe(150);
    expect(result.rowData).toHaveLength(50);
    expect(result.rowData[0]).toEqual({ X: 100, position: 100 });
  });

  it('streams the subscribed rows with a viewport subscription', () => {
    const { table, snapshotTable, subscription, subscriptionListeners } =
      createTable(150);
    const listener = createListener();
    const store = new SnapshotStore(dh, snapshotTable, [], createRow, listener);

    store.setSubscribedRanges([{ first: 10, last: 20 }]);
    expect(table.createViewportSubscription).toHaveBeenCalledWith({
      rows: { first: 10, last: 20 },
      columns: table.columns,
    });

    store.setSubscribedRanges([{ first: 15, last: 25 }]);
    expect(subscription.update).toHaveBeenCalledWith({
      rows: { first: 15, last: 25 },
      columns: table.columns,
    });

    subscriptionListeners.updated({
      detail: { offset: 15, rows: [{ get: () => 'a' }] },
    });
    expect(listener.onData).toHaveBeenCalledWith(15, [
      { X: 'a', position: 15 },
    ]);

    store.setSubscribedRanges([]);
    expect(subscription.close).toHaveBeenCalled();
  });

  it('streams each subscribed range with its own subscription', () => {
    const { table, snapshotTable } = createTable(1000);
    const subscriptions: { update: jest.Mock; close: jest.Mock }[] = [];
    table.createViewportSubscription.mockImplementation(() => {
      const subscription = {
        addEventListener: jest.fn(),
        update: jest.fn(),
        close: jest.fn(),
      };
      subscriptions.push(subscription);
      return subscription;
    });
    const store = new SnapshotStore(
      dh,
      snapshotTable,
      [],
      createRow,
      createListener()
    );

    store.setSubscribedRanges([
      { first: 0, last: 0 },
      { first: 500, last: 520 },
    ]);
    expect(subscriptions).toHaveLength(2);

    store.setSubscribedRanges([
      { first: 0, last: 0 },
      { first: 510, last: 530 },
    ]);
    expect(subscriptions[0].update).not.toHaveBeenCalled();
    expect(subscriptions[1].update).toHaveBeenCalledWith({
      rows: { first: 510, last: 530 },
      columns: table.columns,
    });

    store.setSubscribedRanges([{ first: 5, last: 25 }]);
    expect(subscriptions[0].update).toHaveBeenCalledWith({
      rows: { first: 5, last: 25 },
      columns: table.columns,
    });
    expect(subscriptions[1].close).toHaveBeenCalled();
    expect(subscriptions).toHaveLength(2);
  });

  it('reports size changes and closes the tables it owns', () => {
    const { table, snapshotTable, listeners } = createTable(150);
    const owned = { close: jest.fn() };
    const listener = createListener();
    const store = new SnapshotStore(
      dh,
      snapshotTable,
      [owned],
      createRow,
      listener
    );

    table.size = 160;
    listeners.sizechanged({});
    expect(listener.onSizeChanged).toHaveBeenCalledWith(160);

    store.close();
    expect(owned.close).toHaveBeenCalled();
    expect(table.close).not.toHaveBeenCalled();
  });
});
