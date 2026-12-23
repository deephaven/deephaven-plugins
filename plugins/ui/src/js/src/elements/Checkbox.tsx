import {
  SpectrumCheckbox,
  type SpectrumCheckboxProps,
} from '@deephaven/components';
import { usePendingProps } from './hooks/usePendingCallbacks';
import { useOptimisticValue } from './hooks/useOptimisticValue';

export function Checkbox(props: SpectrumCheckboxProps): JSX.Element {
  const {
    isSelected: propIsSelected,
    onChange: propOnChange,
    ...otherProps
  } = usePendingProps(props, { isOpen: true });
  const [isSelected, onChange] = useOptimisticValue(
    propIsSelected,
    propOnChange
  );

  return (
    <SpectrumCheckbox
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...otherProps}
      isSelected={isSelected}
      onChange={onChange}
    />
  );
}

export default Checkbox;
