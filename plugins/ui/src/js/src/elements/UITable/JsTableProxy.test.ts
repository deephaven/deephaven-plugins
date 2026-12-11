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
});
