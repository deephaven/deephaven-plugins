import { useSelector } from 'react-redux';
import {
  Picker as DHPicker,
  type PickerProps as DHPickerProps,
} from '@deephaven/components';
import {
  Picker as DHPickerJSApi,
  type PickerProps as DHPickerJSApiProps,
} from '@deephaven/jsapi-components';
import { isElementOfType } from '@deephaven/react-hooks';
import type { dh } from '@deephaven/jsapi-types';
import { ApiContext } from '@deephaven/jsapi-bootstrap';
import { getSettings, type RootState } from '@deephaven/redux';
import {
  type SerializedPickerProps,
  usePickerProps,
  type WrappedDHPickerJSApiProps,
} from './hooks/usePickerProps';
import ObjectView from './ObjectView';
import { useObjectViewObject } from './hooks/useObjectViewObject';
import { usePendingProps } from './hooks/usePendingCallbacks';
import { useOptimisticValue } from './hooks/useOptimisticValue';
import UriObjectView from './UriObjectView';
import { getErrorShortMessage } from '../widget/WidgetErrorUtils';

export function Picker(
  props: SerializedPickerProps<
    DHPickerProps | WrappedDHPickerJSApiProps<DHPickerJSApiProps>
  >
): JSX.Element | null {
  const settings = useSelector(getSettings<RootState>);
  const {
    children,
    selectedKey: propSelectedKey,
    onChange: propOnChange,
    onSelectionChange: propOnSelectionChange,
    ...otherPickerProps
  } = usePickerProps(usePendingProps(props, { isField: true }));
  const [selectedKey, onChange] = useOptimisticValue(
    propSelectedKey,
    propOnChange ?? propOnSelectionChange
  );
  const pickerProps = { ...otherPickerProps, selectedKey, onChange };

  const isObjectView =
    isElementOfType(children, ObjectView) ||
    isElementOfType(children, UriObjectView);
  const {
    widget: table,
    api,
    isLoading,
    error,
  } = useObjectViewObject<dh.Table>(children);

  if (isObjectView) {
    if (error != null) {
      const message = getErrorShortMessage(error);
      return (
        // eslint-disable-next-line react/jsx-props-no-spreading
        <DHPicker {...pickerProps} errorMessage={message} isInvalid />
      );
    }
    if (isLoading || table == null || api == null) {
      return (
        // eslint-disable-next-line react/jsx-props-no-spreading
        <DHPicker isLoading {...pickerProps} />
      );
    }
    return (
      <ApiContext.Provider value={api}>
        {/* eslint-disable-next-line react/jsx-props-no-spreading */}
        <DHPickerJSApi {...pickerProps} table={table} settings={settings} />
      </ApiContext.Provider>
    );
  }

  // eslint-disable-next-line react/jsx-props-no-spreading
  return <DHPicker {...pickerProps}>{children}</DHPicker>;
}

export default Picker;
