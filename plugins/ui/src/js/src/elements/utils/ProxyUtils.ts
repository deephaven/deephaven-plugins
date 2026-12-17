type AnyFunction = (...args: unknown[]) => unknown;

/**
 * What `this` forwarded methods run with.
 * - `caller`: returned as is, so they run with the caller's `this`. Lets a
 *   wrapping object's overrides apply when the inner methods call `this`.
 * - `inner`: bound to the inner object. Needed for objects that are tracked
 *   by identity, e.g. JS API objects.
 * - `innerFromProxy`: run against the inner object when called on the proxy
 *   (or with no `this`), otherwise kept with the caller's `this`. Avoids the
 *   trap for internal accesses, while a model wrapping this proxy can still
 *   call them with itself as `this` so its overrides apply. Functions that are
 *   own properties of the inner object (e.g. arrow function fields, or spies
 *   replacing a method) are returned as is.
 */
export type ForwardedThis = 'caller' | 'inner' | 'innerFromProxy';

export interface ForwardingProxyOptions<T extends object, I extends object> {
  /**
   * Get the object to forward to. Called on every forwarded access, so the
   * inner object can change.
   */
  getInner: (target: T) => I;

  /**
   * Members on this prototype and above are not treated as members of the
   * target, so they're forwarded to the inner object. Use it to skip a shared
   * base class the target and inner object both extend.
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
 * Create a proxy that uses the target's own and class members, and forwards
 * everything else to an inner object.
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
    let member = protoMembers.get(prop);
    if (member === undefined) {
      member = { hasGetter: false, hasSetter: false, isDefined: false };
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
    }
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
      if (member.boundMethod !== undefined) {
        return member.boundMethod;
      }
      if (member.hasGetter) {
        return Reflect.get(t, prop, bindTarget ? t : receiver);
      }
      if (member.isDefined || Object.prototype.hasOwnProperty.call(t, prop)) {
        return Reflect.get(t, prop, t);
      }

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
      if (
        getProtoMember(prop).hasSetter ||
        Object.prototype.hasOwnProperty.call(t, prop)
      ) {
        return Reflect.set(t, prop, value, t);
      }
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
