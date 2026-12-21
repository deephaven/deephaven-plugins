/* eslint-disable class-methods-use-this */
/* eslint-disable max-classes-per-file */
import { createForwardingProxy, type ForwardedThis } from './ProxyUtils';

class Base {
  inherited(): string {
    return 'base';
  }
}

// The target and inner object share members, to check which one is used
class Inner extends Base {
  value = 'inner';

  innerValue = 'inner';

  override inherited(): string {
    return 'inner';
  }

  name(): string {
    return 'inner';
  }

  /** Calls `name` through `this`, so the result shows what `this` was */
  getName(): string {
    return this.name();
  }

  getThis(): unknown {
    return this;
  }
}

class Target extends Base {
  inner: Inner;

  value = 'target';

  private setterValue = '';

  constructor(inner: Inner) {
    super();
    this.inner = inner;
  }

  name(): string {
    return 'target';
  }

  getTargetThis(): unknown {
    return this;
  }

  get targetThis(): unknown {
    return this;
  }

  get targetSetterValue(): string {
    return this.setterValue;
  }

  set targetSetterValue(value: string) {
    this.setterValue = value;
  }
}

type Proxied = Target & Inner;

function makeProxy(
  inner: Inner,
  options: Partial<Parameters<typeof createForwardingProxy>[1]> = {}
): { proxy: Proxied; target: Target } {
  const target = new Target(inner);
  const proxy = createForwardingProxy(target, {
    getInner: t => (t as Target).inner,
    ...options,
  }) as Proxied;
  return { proxy, target };
}

describe('createForwardingProxy', () => {
  it('uses target members over the inner object members', () => {
    const { proxy } = makeProxy(new Inner());
    expect(proxy.value).toBe('target');
    expect(proxy.name()).toBe('target');
    expect(proxy.innerValue).toBe('inner');
    expect('innerValue' in proxy).toBe(true);
  });

  it('sets target members on the target and the rest on the inner object', () => {
    const inner = new Inner();
    const { proxy, target } = makeProxy(inner);
    proxy.value = 'a';
    proxy.targetSetterValue = 'b';
    proxy.innerValue = 'c';
    expect(target.value).toBe('a');
    expect(inner.value).toBe('inner');
    expect(target.targetSetterValue).toBe('b');
    expect(inner.innerValue).toBe('c');
    expect(Object.prototype.hasOwnProperty.call(target, 'innerValue')).toBe(
      false
    );
  });

  it('forwards members the target only inherits from the base prototype', () => {
    const inner = new Inner();
    expect(makeProxy(inner).proxy.inherited()).toBe('base');
    expect(
      makeProxy(inner, { basePrototype: Base.prototype }).proxy.inherited()
    ).toBe('inner');
  });

  it.each([
    [false, 'proxy'],
    [true, 'target'],
  ] as const)(
    'with bindTarget %s, runs target methods and getters with the %s',
    (bindTarget, expected) => {
      const { proxy, target } = makeProxy(new Inner(), { bindTarget });
      const expectedThis = expected === 'proxy' ? proxy : target;
      expect(proxy.getTargetThis()).toBe(expectedThis);
      expect(proxy.targetThis).toBe(expectedThis);
    }
  );

  describe.each<[ForwardedThis, 'proxy' | 'inner', 'caller' | 'inner']>([
    ['caller', 'proxy', 'caller'],
    ['inner', 'inner', 'inner'],
    ['innerFromProxy', 'inner', 'caller'],
  ])('forwardedThis %s', (forwardedThis, fromProxy, fromCaller) => {
    it(`runs forwarded methods with the ${fromProxy} when called on the proxy`, () => {
      const inner = new Inner();
      const { proxy } = makeProxy(inner, { forwardedThis });
      expect(proxy.getThis()).toBe(fromProxy === 'proxy' ? proxy : inner);
      // With `this` as the proxy, the target's `name` is used
      expect(proxy.getName()).toBe(fromProxy === 'proxy' ? 'target' : 'inner');
      expect(proxy.getThis).toBe(proxy.getThis);
    });

    it(`runs forwarded methods with the ${fromCaller} when called with another this`, () => {
      const inner = new Inner();
      const { proxy } = makeProxy(inner, { forwardedThis });
      const caller = { name: () => 'caller' };
      expect(proxy.getThis.call(caller)).toBe(
        fromCaller === 'caller' ? caller : inner
      );
      expect(proxy.getName.call(caller)).toBe(
        fromCaller === 'caller' ? 'caller' : 'inner'
      );
    });
  });

  it.each<ForwardedThis>(['inner', 'innerFromProxy'])(
    'with forwardedThis %s, uses the current inner object after it changes',
    forwardedThis => {
      const { proxy } = makeProxy(new Inner(), { forwardedThis });
      proxy.getThis();
      const newInner = new Inner();
      proxy.inner = newInner;
      expect(proxy.getThis()).toBe(newInner);
    }
  );

  it('with forwardedThis inner, binds functions set on the inner object', () => {
    const inner = new Inner();
    const getThis = jest.fn(function getThisMock(this: unknown) {
      return this;
    });
    inner.getThis = getThis;
    const { proxy } = makeProxy(inner, { forwardedThis: 'inner' });
    expect(proxy.getThis()).toBe(inner);
    expect(getThis).toHaveBeenCalled();
  });

  it('with forwardedThis innerFromProxy, returns functions set on the inner object as is', () => {
    const inner = new Inner();
    const getThis = jest.fn();
    inner.getThis = getThis;
    const { proxy } = makeProxy(inner, { forwardedThis: 'innerFromProxy' });
    expect(proxy.getThis).toBe(getThis);
  });
});
