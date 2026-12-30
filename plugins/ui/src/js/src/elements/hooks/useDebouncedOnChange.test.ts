import { act, renderHook } from '@testing-library/react';
import useDebouncedOnChange from './useDebouncedOnChange';

const DEBOUNCE_MS = 250;

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useDebouncedOnChange', () => {
  it('debounces rapid changes into one onChange call', () => {
    const onChange = jest.fn(() => Promise.resolve());
    const { result } = renderHook(() => useDebouncedOnChange('hi', onChange));

    act(() => {
      const [, handleChange] = result.current;
      handleChange('w');
      handleChange('wo');
      handleChange('wor');
    });
    expect(onChange).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(DEBOUNCE_MS);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('wor');
  });

  it('does not drop a pending change when the onChange prop identity changes', () => {
    // An unmemoized server handler is a new callable every render. A pending
    // call has to survive that and fire with the latest one, or the user's
    // last keystrokes are lost.
    const first = jest.fn(() => Promise.resolve());
    const second = jest.fn(() => Promise.resolve());
    const { result, rerender } = renderHook(
      ({ onChange }) => useDebouncedOnChange('hi', onChange),
      { initialProps: { onChange: first } }
    );

    act(() => {
      const [, handleChange] = result.current;
      handleChange('world');
    });

    // Re-render with a new callable identity while the call is pending.
    rerender({ onChange: second });

    act(() => {
      jest.advanceTimersByTime(DEBOUNCE_MS);
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith('world');
  });

  it('cancels the pending change on unmount', () => {
    const onChange = jest.fn(() => Promise.resolve());
    const { result, unmount } = renderHook(() =>
      useDebouncedOnChange('hi', onChange)
    );

    act(() => {
      const [, handleChange] = result.current;
      handleChange('world');
    });
    unmount();

    act(() => {
      jest.advanceTimersByTime(DEBOUNCE_MS);
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  describe('when the server re-renders before the change resolves', () => {
    function renderWithDeferredChanges() {
      const resolvers: (() => void)[] = [];
      const onChange = jest.fn(
        () =>
          new Promise<void>(resolve => {
            resolvers.push(resolve);
          })
      );
      const hook = renderHook(
        ({ propValue }) => useDebouncedOnChange(propValue, onChange),
        { initialProps: { propValue: 'hi' } }
      );
      const change = (value: string) =>
        act(() => {
          const [, handleChange] = hook.result.current;
          handleChange(value);
          jest.advanceTimersByTime(DEBOUNCE_MS);
        });
      const resolve = (index: number) =>
        act(async () => {
          resolvers[index]();
        });
      return { ...hook, change, resolve };
    }

    it('shows the server value once the change resolves', async () => {
      const { result, rerender, change, resolve } = renderWithDeferredChanges();

      change('abc');
      rerender({ propValue: 'ABC' });
      expect(result.current[0]).toBe('abc');

      await resolve(0);
      expect(result.current[0]).toBe('ABC');
    });

    it('keeps a newer change when an older one resolves', async () => {
      const { result, rerender, change, resolve } = renderWithDeferredChanges();

      change('a');
      change('ab');
      rerender({ propValue: 'A' });
      await resolve(0);
      expect(result.current[0]).toBe('ab');

      rerender({ propValue: 'AB' });
      await resolve(1);
      expect(result.current[0]).toBe('AB');
    });

    it('keeps the change in an uncontrolled input once it resolves', async () => {
      // Uncontrolled inputs pass their default, which never changes
      const { result, change, resolve } = renderWithDeferredChanges();

      change('abc');
      await resolve(0);
      expect(result.current[0]).toBe('abc');
    });
  });

  it('keeps the change in an uncontrolled input without a handler', async () => {
    const { result } = renderHook(() =>
      useDebouncedOnChange('default', undefined)
    );

    act(() => {
      const [, handleChange] = result.current;
      handleChange('abc');
    });
    await act(async () => {
      jest.advanceTimersByTime(DEBOUNCE_MS);
    });
    expect(result.current[0]).toBe('abc');
  });
});
