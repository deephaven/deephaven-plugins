import { act, renderHook } from '@testing-library/react';
import useOptimisticValue from './useOptimisticValue';

function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>(r => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('useOptimisticValue', () => {
  it('shows the new value until the change resolves', async () => {
    const change = deferred();
    const onChange = jest.fn(() => change.promise);
    const { result, rerender } = renderHook(
      ({ value }) => useOptimisticValue<string>(value, onChange),
      { initialProps: { value: 'a' } }
    );

    act(() => {
      result.current[1]?.('b');
    });
    expect(onChange).toHaveBeenCalledWith('b');
    expect(result.current[0]).toBe('b');

    rerender({ value: 'a' });
    expect(result.current[0]).toBe('b');

    rerender({ value: 'b' });
    await act(async () => {
      change.resolve();
    });
    expect(result.current[0]).toBe('b');
  });

  it('shows the latest value when changes overlap', async () => {
    const first = deferred();
    const second = deferred();
    const onChange = jest
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { result } = renderHook(() =>
      useOptimisticValue<string>('a', onChange)
    );

    act(() => {
      result.current[1]?.('b');
      result.current[1]?.('c');
    });
    await act(async () => {
      first.resolve();
    });
    expect(result.current[0]).toBe('c');

    await act(async () => {
      second.resolve();
    });
    expect(result.current[0]).toBe('a');
  });

  it('does not control an uncontrolled value', () => {
    const onChange = jest.fn(() => deferred().promise);
    const { result } = renderHook(() =>
      useOptimisticValue<string>(undefined, onChange)
    );

    act(() => {
      result.current[1]?.('b');
    });
    expect(result.current[0]).toBeUndefined();
  });

  it('returns no change handler without a callback', () => {
    const { result } = renderHook(() => useOptimisticValue<string>('a'));
    expect(result.current[1]).toBeUndefined();
  });
});
