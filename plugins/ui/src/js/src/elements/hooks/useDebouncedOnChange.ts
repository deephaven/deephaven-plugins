import { useState, useCallback, useRef } from 'react';
import Log from '@deephaven/log';
import { useDebouncedCallback, usePrevious } from '@deephaven/react-hooks';

const VALUE_CHANGE_DEBOUNCE = 250;

function useDebouncedOnChange<T, P = T>(
  propValue: P,
  propOnChange: (() => void) | ((newValue: T) => Promise<void>) | undefined,
  isFocused = false
): [T | P, (newValue: T) => void] {
  const [value, setValue] = useState<T | P>(propValue);
  const [pending, setPending] = useState(false);
  const prevPropValue = usePrevious(propValue);
  const prevIsFocused = usePrevious(isFocused);
  const prevPending = usePrevious(pending);
  // Whether a new propValue arrived and was skipped while a change was pending
  const hasSkippedPropValue = useRef(false);
  // Identifies the latest user change, so an older change resolving doesn't clear `pending` while a newer one is queued
  const latestChangeId = useRef(0);
  const log = Log.module('@deephaven/js-plugin-ui/useDebouncedValue');

  // Update local value to match a new propValue from the server when no user
  // changes are queued. Skip while the input is focused so we don't change the
  // value out from under the user while they are typing. When the input loses
  // focus, sync to the latest propValue even if it didn't change on this
  // render. The server sends the re-render from a change before the change
  // resolves, so also sync once the user's changes have all been handled if a
  // new propValue was skipped while they were pending. Uncontrolled inputs pass
  // their unchanging default as propValue, so they're never reset to it.
  const justBlurred = prevIsFocused === true && isFocused === false;
  const propValueChanged = propValue !== prevPropValue;
  if (propValueChanged && pending) {
    hasSkippedPropValue.current = true;
  }
  const justSettled = prevPending === true && !pending;
  const syncSkippedPropValue = justSettled && hasSkippedPropValue.current;
  if (justSettled) {
    hasSkippedPropValue.current = false;
  }
  if (
    (propValueChanged || justBlurred || syncSkippedPropValue) &&
    propValue !== value &&
    propValue !== undefined &&
    !pending &&
    !isFocused
  ) {
    setValue(propValue);
  }

  // useDebouncedCallback cancels its pending call when the callback identity
  // changes, and an unmemoized server handler is a new callable every render.
  // Keying the debounce on propOnChange would drop the user's last keystrokes
  // whenever a re-render landed mid-typing, so keep one debounced instance and
  // read the latest callable when it fires.
  const propOnChangeRef = useRef(propOnChange);
  propOnChangeRef.current = propOnChange;

  const propDebouncedOnChange = useCallback(
    async (newValue: T) => {
      const changeId = latestChangeId.current;
      try {
        await propOnChangeRef.current?.(newValue);
      } catch (e) {
        log.warn('Error returned from onChange', e);
      }
      if (changeId === latestChangeId.current) {
        setPending(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const debouncedOnChange = useDebouncedCallback(
    propDebouncedOnChange,
    VALUE_CHANGE_DEBOUNCE
  );

  const onChange = useCallback(
    (newValue: T) => {
      latestChangeId.current += 1;
      setPending(true);
      debouncedOnChange(newValue);
      setValue(newValue);
    },
    [debouncedOnChange]
  );

  return [value, onChange] as const;
}

export default useDebouncedOnChange;
