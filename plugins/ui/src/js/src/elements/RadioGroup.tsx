import {
  RadioGroup as DHRadioGroup,
  type RadioGroupProps as DHRadioGroupProps,
  type Orientation,
} from '@deephaven/components';
import { type SerializedFocusEventProps } from './model/SerializedPropTypes';
import { useFocusEventCallback } from './hooks/useFocusEventCallback';
import { usePendingProps } from './hooks/usePendingCallbacks';
import { useOptimisticValue } from './hooks/useOptimisticValue';

export type SerializedRadioGroupProps = Omit<
  SerializedFocusEventProps<DHRadioGroupProps>,
  'orientation'
> & {
  orientation?: Orientation | Uppercase<Orientation>;
};

export function RadioGroup(
  serializedProps: SerializedRadioGroupProps
): JSX.Element {
  const {
    onFocus: serializedOnFocus,
    onBlur: serializedOnBlur,
    orientation: orientationMaybeUppercase,
    value: propValue,
    onChange: propOnChange,
    ...props
  } = usePendingProps(serializedProps, {
    isField: true,
    isOpen: true,
  });
  const [value, onChange] = useOptimisticValue(propValue, propOnChange);
  const onFocus = useFocusEventCallback(serializedOnFocus);
  const onBlur = useFocusEventCallback(serializedOnBlur);
  const orientationLc = orientationMaybeUppercase?.toLowerCase() as
    | Orientation
    | undefined;

  return (
    <DHRadioGroup
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
      value={value}
      onChange={onChange}
      onFocus={onFocus}
      onBlur={onBlur}
      orientation={orientationLc}
    />
  );
}

export default RadioGroup;
