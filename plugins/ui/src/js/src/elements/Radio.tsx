import {
  Radio as DHRadio,
  type RadioProps as DHRadioProps,
} from '@deephaven/components';
import {
  type SerializedFocusEventProps,
  type SerializedKeyboardEventProps,
} from './model/SerializedPropTypes';
import { useFocusEventCallback } from './hooks/useFocusEventCallback';
import { useKeyboardEventCallback } from './hooks/useKeyboardEventCallback';
import { usePendingProps } from './hooks/usePendingCallbacks';

export type SerializedRadioProps = SerializedFocusEventProps<
  SerializedKeyboardEventProps<DHRadioProps>
>;

export function Radio(serializedProps: SerializedRadioProps): JSX.Element {
  const {
    onFocus: serializedOnFocus,
    onBlur: serializedOnBlur,
    onKeyDown: serializedOnKeyDown,
    onKeyUp: serializedOnKeyUp,
    value: valueProp,
    children,
    ...props
  } = usePendingProps(serializedProps, { isOpen: true });
  const onFocus = useFocusEventCallback(serializedOnFocus);
  const onBlur = useFocusEventCallback(serializedOnBlur);
  const onKeyDown = useKeyboardEventCallback(serializedOnKeyDown);
  const onKeyUp = useKeyboardEventCallback(serializedOnKeyUp);

  const value = valueProp ?? (typeof children === 'string' ? children : '');

  return (
    <DHRadio
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
      value={value}
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
    >
      {children}
    </DHRadio>
  );
}

export default Radio;
