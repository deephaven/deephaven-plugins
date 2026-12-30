import { useCallback, useRef, useState } from 'react';

/**
 * Show the value the user changed to while the server handles the change, rather than the previous controlled value.
 * The server responds after the re-render the change triggers, so `propValue` is up to date once the change resolves.
 * @param propValue The controlled value from the server. `undefined` means uncontrolled, which is passed through as is.
 * @param onChange Server callback for the change. May receive a narrower type than the controlled value accepts.
 * @returns The value to display, and a change handler that keeps the new value until the server has handled it
 */
export function useOptimisticValue<T, C extends T = T>(
  propValue: T | undefined,
  onChange?: (value: C) => unknown
): [T | undefined, ((value: C) => void) | undefined] {
  const [pending, setPending] = useState<{ value: T } | null>(null);
  const latestChangeId = useRef(0);

  const handleChange = useCallback(
    (value: C) => {
      latestChangeId.current += 1;
      const changeId = latestChangeId.current;
      const clearPending = () => {
        if (changeId === latestChangeId.current) {
          setPending(null);
        }
      };
      setPending({ value });
      // Errors are logged by the tracked server callback
      Promise.resolve(onChange?.(value)).then(clearPending, clearPending);
    },
    [onChange]
  );

  const value =
    pending != null && propValue !== undefined ? pending.value : propValue;

  return [value, onChange == null ? undefined : handleChange];
}

export default useOptimisticValue;
