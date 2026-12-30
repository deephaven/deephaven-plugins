import {
  TextField as DHCTextField,
  type TextFieldProps as DHCTextFieldProps,
} from '@deephaven/components';
import useTextInputProps from './hooks/useTextInputProps';
import { usePendingProps } from './hooks/usePendingCallbacks';
import { type SerializedTextInputEventProps } from './model';

export function TextField(
  props: SerializedTextInputEventProps<DHCTextFieldProps, string>
): JSX.Element {
  const textFieldProps = useTextInputProps(
    usePendingProps(props, { isField: true }),
    ''
  );

  // eslint-disable-next-line react/jsx-props-no-spreading
  return <DHCTextField {...textFieldProps} />;
}

TextField.displayName = 'TextField';

export default TextField;
