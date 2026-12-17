/* eslint-disable max-classes-per-file */
import { createForwardingProxy } from './ProxyUtils';

class Inner {
  value = 'inner';

  getThis(): unknown {
    return this;
  }
}

class Base {
  // eslint-disable-next-line class-methods-use-this
  baseValue(): string {
    return 'base';
  }
}

class Target extends Base {
  inner: Inner;

  private ownValue = 'target';

  constructor(inner: Inner) {
    super();
    this.inner = inner;
  }

  get targetValue(): string {
    return this.ownValue;
  }

  set targetValue(value: string) {
    this.ownValue = value;
  }
}

type Proxied = Target & Inner;

function makeProxy(
  inner: Inner,
  options: Partial<Parameters<typeof createForwardingProxy>[1]> = {}
): Proxied {
  return createForwardingProxy(new Target(inner), {
    getInner: target => target.inner,
    ...options,
  }) as Proxied;
}

describe('createForwardingProxy', () => {
  it('uses target members and forwards the rest', () => {
    const inner = new Inner();
    const proxy = makeProxy(inner);
    expect(proxy.targetValue).toBe('target');
    expect(proxy.value).toBe('inner');
    expect('value' in proxy).toBe(true);

    proxy.targetValue = 'a';
    proxy.value = 'b';
    expect(proxy.targetValue).toBe('a');
    expect(inner.value).toBe('b');
  });

  it('forwards members on and above the base prototype', () => {
    const inner = Object.assign(new Inner(), { baseValue: () => 'inner' });
    const proxy = makeProxy(inner, { basePrototype: Base.prototype });
    expect(proxy.baseValue()).toBe('inner');
    expect(makeProxy(inner).baseValue()).toBe('base');
  });

  describe('innerFromProxy', () => {
    it('runs forwarded methods against the inner object when called on the proxy', () => {
      const inner = new Inner();
      const proxy = makeProxy(inner, { forwardedThis: 'innerFromProxy' });
      expect(proxy.getThis()).toBe(inner);
      expect(proxy.getThis).toBe(proxy.getThis);
    });

    it('keeps the caller `this` for other callers', () => {
      const proxy = makeProxy(new Inner(), { forwardedThis: 'innerFromProxy' });
      const caller = {};
      expect(proxy.getThis.call(caller)).toBe(caller);
    });

    it('uses the current inner object after it changes', () => {
      const proxy = makeProxy(new Inner(), { forwardedThis: 'innerFromProxy' });
      proxy.getThis();
      const newInner = new Inner();
      proxy.inner = newInner;
      expect(proxy.getThis()).toBe(newInner);
    });

    it('returns functions set on the inner object as is', () => {
      const inner = new Inner();
      const getThis = jest.fn();
      inner.getThis = getThis;
      const proxy = makeProxy(inner, { forwardedThis: 'innerFromProxy' });
      expect(proxy.getThis).toBe(getThis);
    });
  });
});
