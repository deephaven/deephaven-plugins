import { useSelector } from 'react-redux';
import { MultiSelect as DHMultiSelect } from '@deephaven/components';
import { MultiSelect as DHMultiSelectJSApi } from '@deephaven/jsapi-components';
import { isElementOfType } from '@deephaven/react-hooks';
import type { dh } from '@deephaven/jsapi-types';
import { ApiContext } from '@deephaven/jsapi-bootstrap';
import { getSettings, type RootState } from '@deephaven/redux';
import {
  type SerializedMultiSelectProps,
  useMultiSelectProps,
} from './hooks/useMultiSelectProps';
import ObjectView from './ObjectView';
import { useObjectViewObject } from './hooks/useObjectViewObject';
import { usePendingProps } from './hooks/usePendingCallbacks';
import { useOptimisticValue } from './hooks/useOptimisticValue';
import UriObjectView from './UriObjectView';
import { getErrorShortMessage } from '../widget/WidgetErrorUtils';

export function MultiSelect(
  props: SerializedMultiSelectProps
): JSX.Element | null {
  const settings = useSelector(getSettings<RootState>);
  const {
    children,
    selectedKeys: propSelectedKeys,
    onChange: propOnChange,
    onSelectionChange: propOnSelectionChange,
    inputValue: propInputValue,
    onInputChange: propOnInputChange,
    ...otherMultiSelectProps
  } = useMultiSelectProps(usePendingProps(props, { isField: true }));
  const [selectedKeys, onChange] = useOptimisticValue(
    propSelectedKeys,
    propOnChange ?? propOnSelectionChange
  );
  const [inputValue, onInputChange] = useOptimisticValue(
    propInputValue,
    propOnInputChange
  );
  const multiSelectProps = {
    ...otherMultiSelectProps,
    selectedKeys,
    onChange,
    inputValue,
    onInputChange,
  };

  const isObjectView =
    isElementOfType(children, ObjectView) ||
    isElementOfType(children, UriObjectView);
  const { widget: table, api, error } = useObjectViewObject<dh.Table>(children);

  if (isObjectView) {
    if (error != null) {
      const message = getErrorShortMessage(error);
      return (
        <DHMultiSelect
          // eslint-disable-next-line react/jsx-props-no-spreading
          {...multiSelectProps}
          errorMessage={message}
          validationState="invalid"
        />
      );
    }
    // Don't gate on `isLoading` as it flips true on server round-trips and
    // would unmount/remount the spectrum MultiSelect, closing any open
    // popover.
    if (table == null || api == null) {
      return (
        // eslint-disable-next-line react/jsx-props-no-spreading
        <DHMultiSelect loadingState="loading" {...multiSelectProps} />
      );
    }
    return (
      <ApiContext.Provider value={api}>
        <DHMultiSelectJSApi
          // eslint-disable-next-line react/jsx-props-no-spreading
          {...multiSelectProps}
          table={table}
          settings={settings}
        />
      </ApiContext.Provider>
    );
  }

  return (
    // eslint-disable-next-line react/jsx-props-no-spreading
    <DHMultiSelect {...multiSelectProps}>{children}</DHMultiSelect>
  );
}

export default MultiSelect;
