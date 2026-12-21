import { Children, type ReactNode } from 'react';
import {
  CheckboxGroup as DHCheckboxGroup,
  type CheckboxGroupProps as DHCheckboxGroupProps,
  SpectrumCheckbox,
} from '@deephaven/components';
import { isElementOfType } from '@deephaven/react-hooks';
import { Checkbox } from './Checkbox';
import { usePendingProps } from './hooks/usePendingCallbacks';
import { useOptimisticValue } from './hooks/useOptimisticValue';

/**
 * The DH CheckboxGroup only keeps Spectrum Checkbox children and turns anything else into a text checkbox,
 * so render our Checkbox children as Spectrum Checkboxes. The group shows the pending state for its changes.
 */
function toSpectrumCheckboxes(children: ReactNode): ReactNode {
  return Children.map(children, child =>
    isElementOfType(child, Checkbox) ? (
      // eslint-disable-next-line react/jsx-props-no-spreading
      <SpectrumCheckbox key={child.key} {...child.props} />
    ) : (
      child
    )
  );
}

export function CheckboxGroup(props: DHCheckboxGroupProps): JSX.Element {
  const {
    children,
    value: propValue,
    onChange: propOnChange,
    ...otherProps
  } = usePendingProps(props, { isField: true, isOpen: true });
  const [value, onChange] = useOptimisticValue(propValue, propOnChange);

  return (
    <DHCheckboxGroup
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...otherProps}
      value={value}
      onChange={onChange}
    >
      {toSpectrumCheckboxes(children)}
    </DHCheckboxGroup>
  );
}

export default CheckboxGroup;
