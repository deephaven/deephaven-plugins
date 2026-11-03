import { act, renderHook } from '@testing-library/react';
import usePendingCallbacks from './usePendingCallbacks';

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
