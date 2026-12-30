import { act, renderHook } from '@testing-library/react';
import usePendingCallbacks, {
  CALLBACK_PENDING_CLASS_NAME,
  CALLBACK_PENDING_FIELD_CLASS_NAME,
  CALLBACK_PENDING_OPEN_CLASS_NAME,
  type PendingPropsOptions,
  usePendingProps,
} from './usePendingCallbacks';

const neverResolves = () =>
  new Promise<void>(() => {
    // Never resolves
  });

describe('usePendingCallbacks', () => {
  it('returns undefined for an undefined callback', () => {
    const { result } = renderHook(() => usePendingCallbacks());
    expect(result.current.trackCallback(undefined)).toBeUndefined();
  });

  it('returns the same wrapped callback for the same input', () => {
    const callback = jest.fn();
    const { result } = renderHook(() => usePendingCallbacks());
    expect(result.current.trackCallback(callback)).toBe(
      result.current.trackCallback(callback)
    );
  });

  it('is not pending for callbacks that do not return a promise', () => {
    const callback = jest.fn<string, [string]>(() => 'result');
    const { result } = renderHook(() => usePendingCallbacks());
    act(() => {
      expect(result.current.trackCallback(callback)?.('arg')).toBe('result');
    });
    expect(callback).toHaveBeenCalledWith('arg');
    expect(result.current.isPending).toBe(false);
  });

  it('is pending until all returned promises settle', async () => {
    let resolveA: () => void = () => undefined;
    let rejectB: (e: Error) => void = () => undefined;
    const a = jest.fn(
      () =>
        new Promise<void>(resolve => {
          resolveA = resolve;
        })
    );
    const b = jest.fn(
      () =>
        new Promise<void>((_, reject) => {
          rejectB = reject;
        })
    );
    const { result } = renderHook(() => usePendingCallbacks());

    let promiseB: Promise<void> | undefined;
    act(() => {
      result.current.trackCallback(a)?.();
      promiseB = result.current.trackCallback(b)?.();
    });
    expect(result.current.isPending).toBe(true);

    await act(async () => {
      resolveA();
    });
    expect(result.current.isPending).toBe(true);

    await act(async () => {
      rejectB(new Error('test'));
      await expect(promiseB).rejects.toThrow('test');
    });
    expect(result.current.isPending).toBe(false);
  });
});

describe('usePendingProps', () => {
  it('adds the pending class names while a callback prop is pending', async () => {
    let resolve: () => void = () => undefined;
    const onChange = jest.fn<Promise<void>, [string]>(
      () =>
        new Promise<void>(r => {
          resolve = r;
        })
    );
    const { result } = renderHook(() =>
      usePendingProps(
        { label: 'Label', onChange, UNSAFE_className: 'custom' },
        { isField: true }
      )
    );
    expect(result.current.label).toBe('Label');
    expect(result.current.UNSAFE_className).toBe('custom');

    act(() => {
      result.current.onChange('value');
    });
    expect(onChange).toHaveBeenCalledWith('value');
    expect(result.current.UNSAFE_className).toBe(
      `custom ${CALLBACK_PENDING_CLASS_NAME} ${CALLBACK_PENDING_FIELD_CLASS_NAME}`
    );

    await act(async () => {
      resolve();
    });
    expect(result.current.UNSAFE_className).toBe('custom');
  });

  it('only adds the field class name for fields', () => {
    const onPress = jest.fn(
      () =>
        new Promise<void>(() => {
          // Never resolves
        })
    );
    const { result } = renderHook(() =>
      usePendingProps<{ onPress: typeof onPress; UNSAFE_className?: string }>({
        onPress,
      })
    );

    act(() => {
      result.current.onPress();
    });
    expect(result.current.UNSAFE_className).toBe(CALLBACK_PENDING_CLASS_NAME);
  });

  it.each<
    [
      string,
      {
        onPress: typeof neverResolves;
        isQuiet?: boolean;
        UNSAFE_className?: string;
      },
      PendingPropsOptions | undefined,
    ]
  >([
    ['open elements', { onPress: neverResolves }, { isOpen: true }],
    ['quiet elements', { onPress: neverResolves, isQuiet: true }, undefined],
  ])('adds the open class name for %s', (_, props, options) => {
    const { result } = renderHook(() => usePendingProps(props, options));

    act(() => {
      result.current.onPress();
    });
    expect(result.current.UNSAFE_className).toBe(
      `${CALLBACK_PENDING_CLASS_NAME} ${CALLBACK_PENDING_OPEN_CLASS_NAME}`
    );
  });
});
