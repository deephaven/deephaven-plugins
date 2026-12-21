type AnyFunction = (...args: unknown[]) => unknown;

/**
 * What `this` forwarded methods (methods read from the inner object) run with.
 *
 * For example, `proxy` forwards to `inner`, `inner.text()` returns
 * `this.format()`, and `outer` is another object that calls `text` with
 * itself as `this` (e.g. a wrapping model whose proxy uses `caller`):
 *
 * | Call                     | `caller` | `inner` | `innerFromProxy` |
 * | ------------------------ | -------- | ------- | ---------------- |
 * | `proxy.text()`           | `proxy`  | `inner` | `inner`          |
 * | `proxy.text.call(outer)` | `outer`  | `inner` | `outer`          |
 *
 * - `this` is `proxy`: `this.format()` goes back through the trap, so a
 *   `format` defined on the target is used. Every `this` access inside
 *   `text` pays for the trap.
 * - `this` is `inner`: `text` runs directly on `inner`, skipping the trap,
 *   so `format` overrides on the target or `outer` aren't used.
 * - `this` is `outer`: `outer.format` is used, so its overrides apply.
 *
 * Use `inner` for objects tracked by identity, e.g. JS API objects.
 * With `innerFromProxy`, functions that are own properties of the inner object
 * (e.g. arrow function fields, or spies replacing a method) are returned as
 * is.
 */
export type ForwardedThis = 'caller' | 'inner' | 'innerFromProxy';

export interface ForwardingProxyOptions<T extends object, I extends object> {
  /**
   * Get the inner object, which gets everything the target doesn't define.
   * Called on every forwarded access, so the inner object can change.
   */
  getInner: (target: T) => I;

  /**
   * Prototype at which to stop looking for the target's class members. Members
   * the target only inherits from this prototype or its ancestors are read
   * from the inner object instead. Use it when the target and inner object
   * share a base class. E.g. UITableModel and its inner model both extend
   * IrisGridModel, so with `IrisGridModel.prototype`, `addEventListener` adds
   * listeners to the inner model (which dispatches the events) rather than to
   * UITableModel.
   * Defaults to `Object.prototype`.
   */
  basePrototype?: object | null;

  /**
   * Run target methods and getters against the target instead of the proxy,
   * so their internal accesses skip the trap. Only safe if they don't use
   * `this` to reach forwarded members.
   * Defaults to false.
   */
  bindTarget?: boolean;

  /**
   * What `this` forwarded methods run with. Defaults to `caller`.
   */
  forwardedThis?: ForwardedThis;
}

interface ProtoMember {
  hasGetter: boolean;
  hasSetter: boolean;
  /** True if the prop is defined on the target's prototype chain. */
  isDefined: boolean;
  /** Method bound to the target, if `bindTarget` is set */
  boundMethod?: unknown;
}

/**
 * Create a proxy around a target object that forwards to an inner object.
 * - Props set on the target, and methods, getters and setters defined by the
 *   target's class (up to `basePrototype`), are used from the target.
 * - Everything else is read from and written to the inner object.
 *
 * E.g. UITableModel is the target, and the IrisGridModel it wraps is the inner
 * object. UITableModel's overrides are used, and every other model member
 * comes from the wrapped model.
 *
 * The get trap runs for every access, which is hot when the proxy is used
 * while rendering each grid cell. How each prop resolves against the target's
 * prototype chain is cached, since the chain doesn't change, and bound
 * methods are cached.
 *
 * @param target Object to proxy. Its prototype chain must not change.
 * @param options Options for the proxy
 * @returns The proxy
 */
export function createForwardingProxy<T extends object, I extends object>(
  target: T,
  {
    getInner,
    basePrototype = Object.prototype,
    bindTarget = false,
    forwardedThis = 'caller',
  }: ForwardingProxyOptions<T, I>
): T {
  const protoMembers = new Map<PropertyKey, ProtoMember>();
  const getProtoMember = (prop: PropertyKey): ProtoMember => {
    const cached = protoMembers.get(prop);
    if (cached !== undefined) {
      return cached;
    }
    let member: ProtoMember = {
      hasGetter: false,
      hasSetter: false,
      isDefined: false,
    };
    let proto = Object.getPrototypeOf(target);
    while (proto != null && proto !== basePrototype) {
      const descriptor = Object.getOwnPropertyDescriptor(proto, prop);
      if (descriptor != null) {
        member = {
          hasGetter: descriptor.get != null,
          hasSetter: descriptor.set != null,
          isDefined: true,
          boundMethod:
            bindTarget && typeof descriptor.value === 'function'
              ? descriptor.value.bind(target)
              : undefined,
        };
        break;
      }
      proto = Object.getPrototypeOf(proto);
    }
    protoMembers.set(prop, member);
    return member;
  };

  let boundInner: I | null = null;
  const boundMethods = new Map<
    PropertyKey,
    { fn: AnyFunction; bound: unknown }
  >();
  const getBoundMethod = (
    inner: I,
    prop: PropertyKey,
    fn: AnyFunction
  ): unknown => {
    if (boundInner !== inner) {
      boundInner = inner;
      boundMethods.clear();
    }
    const cached = boundMethods.get(prop);
    if (cached?.fn === fn) {
      return cached.bound;
    }
    const bound =
      forwardedThis === 'inner'
        ? fn.bind(inner)
        : function boundInnerMethod(this: unknown, ...args: unknown[]) {
            return fn.apply(
              // eslint-disable-next-line @typescript-eslint/no-use-before-define
              this === proxy || this == null ? inner : this,
              args
            );
          };
    boundMethods.set(prop, { fn, bound });
    return bound;
  };

  const proxy = new Proxy(target, {
    get(t, prop, receiver) {
      const member = getProtoMember(prop);
      // Target class method, already bound to the target (`bindTarget`)
      if (member.boundMethod !== undefined) {
        return member.boundMethod;
      }
      // Target class getter. Without `bindTarget` it runs with the proxy as
      // `this`, so it can reach forwarded members through `this`.
      if (member.hasGetter) {
        return Reflect.get(t, prop, bindTarget ? t : receiver);
      }
      // Other target class members (unbound methods, so they run with the
      // caller's `this`), and props set on the target
      if (member.isDefined || Object.prototype.hasOwnProperty.call(t, prop)) {
        return Reflect.get(t, prop, t);
      }

      // Not defined by the target, so forward to the inner object. Its getters
      // run against the inner object, as they would if read from it directly.
      const inner = getInner(t);
      const value: unknown = Reflect.get(inner, prop, inner);
      if (
        forwardedThis === 'caller' ||
        typeof value !== 'function' ||
        (forwardedThis === 'innerFromProxy' &&
          Object.prototype.hasOwnProperty.call(inner, prop))
      ) {
        return value;
      }
      return getBoundMethod(inner, prop, value as AnyFunction);
    },
    set(t, prop, value) {
      // Target class setters and props set on the target are set on the
      // target. Setters run with the target as `this`, so they must use the
      // inner object directly to reach forwarded members.
      if (
        getProtoMember(prop).hasSetter ||
        Object.prototype.hasOwnProperty.call(t, prop)
      ) {
        return Reflect.set(t, prop, value, t);
      }
      // Everything else is set on the inner object, running its setters
      // against it.
      const inner = getInner(t);
      return Reflect.set(inner, prop, value, inner);
    },
    // Mirror `get` so duck-type checks (`'prop' in proxy`) resolve against
    // the inner object when the target doesn't define the prop.
    has(t, prop) {
      return Reflect.has(t, prop) || Reflect.has(getInner(t), prop);
    },
  });
  return proxy;
}
