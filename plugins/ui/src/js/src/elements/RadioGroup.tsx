import {
  RadioGroup as DHRadioGroup,
  type RadioGroupProps as DHRadioGroupProps,
  type Orientation,
} from '@deephaven/components';
import { type SerializedFocusEventProps } from './model/SerializedPropTypes';
import { useFocusEventCallback } from './hooks/useFocusEventCallback';
import { usePendingProps } from './hooks/usePendingCallbacks';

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
    ...props
  } = usePendingProps(serializedProps, true);
  const onFocus = useFocusEventCallback(serializedOnFocus);
  const onBlur = useFocusEventCallback(serializedOnBlur);
  const orientationLc = orientationMaybeUppercase?.toLowerCase() as
    | Orientation
    | undefined;

  return (
    <DHRadioGroup
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
      onFocus={onFocus}
      onBlur={onBlur}
      orientation={orientationLc}
    />
  );
}

export default RadioGroup;
