import type { dh } from '@deephaven/jsapi-types';
import { TestUtils } from '@deephaven/test-utils';
import JsTableProxy from './JsTableProxy';

describe('JsTableProxy', () => {
  it('calls viewport subscription methods on the real subscription', () => {
    const close = jest.fn();
    const subscription = { close } as unknown as dh.TableViewportSubscription;
    const table = TestUtils.createMockProxy<dh.Table>({
      columns: [],
      customColumns: [],
      setViewport: jest.fn(() => subscription),
    });
    const proxy = new JsTableProxy({
      table,
      layoutHints: {},
      onClose: jest.fn(),
    });

    const proxySubscription = proxy.setViewport(0, 10, []);
    expect(proxySubscription).not.toBe(subscription);

    // The JS API releases the subscription's table by identity, so `this` must be the real subscription
    proxySubscription.close();
    expect(close.mock.contexts[0]).toBe(subscription);
  });

  it('runs table methods and getters against the real table', () => {
    class MockTable {
      columns = [];

      customColumns = [];

      getThis(): unknown {
        return this;
      }

      get self(): unknown {
        return this;
      }
    }
    const table = new MockTable();
    const proxy = new JsTableProxy({
      table: table as unknown as dh.Table,
      layoutHints: {},
      onClose: jest.fn(),
    }) as unknown as MockTable;

    expect(proxy.getThis()).toBe(table);
    expect(proxy.getThis).toBe(proxy.getThis);
    expect(proxy.self).toBe(table);
  });

  it('uses methods replaced on the table', () => {
    const table = {
      columns: [],
      customColumns: [],
      findColumn: jest.fn(),
    };
    const proxy = new JsTableProxy({
      table: table as unknown as dh.Table,
      layoutHints: {},
      onClose: jest.fn(),
    });
    proxy.findColumn('A');
    const findColumn = jest.fn();
    table.findColumn = findColumn;
    proxy.findColumn('B');
    expect(findColumn).toHaveBeenCalledWith('B');
  });
});
