import { renderHook } from '@testing-library/react';
import { useOnChangeDateCallback } from './useDateComponentProps';
import { useOnChangeDateRangeCallback } from './useDateRangePickerProps';
import { useOnChangeTimeCallback } from './useTimeComponentProps';

describe.each([
  ['useOnChangeDateCallback', useOnChangeDateCallback],
  ['useOnChangeDateRangeCallback', useOnChangeDateRangeCallback],
  ['useOnChangeTimeCallback', useOnChangeTimeCallback],
])('%s', (_, useOnChangeCallback) => {
  it("returns the server callback's promise so callers can wait for it", () => {
    const promise = Promise.resolve();
    const callback = jest.fn(() => promise);
    const { result } = renderHook(() => useOnChangeCallback(callback));

    const onChange = result.current as (value: undefined) => unknown;
    expect(onChange(undefined)).toBe(promise);
    expect(callback).toHaveBeenCalledTimes(1);
  });
});
