import classNames from 'classnames';
import { usePressEventCallback } from './usePressEventCallback';
import { useFocusEventCallback } from './useFocusEventCallback';
import { useKeyboardEventCallback } from './useKeyboardEventCallback';
import { usePendingCallbacks } from './usePendingCallbacks';
import { type SerializedButtonEventProps } from '../model/SerializedPropTypes';
import { wrapTextChildren } from '../utils';

export const CALLBACK_PENDING_CLASS_NAME = 'ui-callback-pending';

// returns SpectrumButtonProps
export function useButtonProps<T>(props: SerializedButtonEventProps<T>): T {
  const {
    onPress: propOnPress,
    onPressStart: propsOnPressStart,
    onPressEnd: propsOnPressEnd,
    onPressUp: propsOnPressUp,
    onFocus: propOnFocus,
    onBlur: propOnBlur,
    onKeyDown: propOnKeyDown,
    onKeyUp: propOnKeyUp,
    children,
    ...otherProps
  } = props;
  const { UNSAFE_className } = otherProps as { UNSAFE_className?: string };

  const { isPending, trackCallback } = usePendingCallbacks();

  const onPress = usePressEventCallback(trackCallback(propOnPress));
  const onPressStart = usePressEventCallback(trackCallback(propsOnPressStart));
  const onPressEnd = usePressEventCallback(trackCallback(propsOnPressEnd));
  const onPressUp = usePressEventCallback(trackCallback(propsOnPressUp));
  const onFocus = useFocusEventCallback(trackCallback(propOnFocus));
  const onBlur = useFocusEventCallback(trackCallback(propOnBlur));
  const onKeyDown = useKeyboardEventCallback(trackCallback(propOnKeyDown));
  const onKeyUp = useKeyboardEventCallback(trackCallback(propOnKeyUp));

  return {
    onPress,
    onPressStart,
    onPressEnd,
    onPressUp,
    onFocus,
    onBlur,
    onKeyDown,
    onKeyUp,
    children: wrapTextChildren(children),
    ...otherProps,
    UNSAFE_className: classNames(UNSAFE_className, {
      [CALLBACK_PENDING_CLASS_NAME]: isPending,
    }),
  } as T;
}

export default useButtonProps;
