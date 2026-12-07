import React, { useCallback, useContext, useMemo, useState } from 'react';
import { useDhId, usePersistentStateFilter } from '@deephaven/dashboard';
import { type UriVariableDescriptor } from '@deephaven/jsapi-bootstrap';
import type { dh } from '@deephaven/jsapi-types';
import {
  usePersistentState,
  type WidgetComponentProps,
} from '@deephaven/plugin';
import { nanoid } from 'nanoid';
import { type WidgetData, type WidgetDataUpdate } from './widget/WidgetTypes';
import WidgetHandler from './widget/WidgetHandler';
import { type WidgetStatus } from './layout/WidgetStatusContext';
import {
  PendingContentContext,
  usePendingContent,
  usePendingContentTracker,
} from './layout/PendingContentContext';
import usePendingContentFilter from './layout/usePendingContentFilter';
import unclaimedEntryFilter from './layout/UnclaimedEntryFilter';

type UIComponentProps = WidgetComponentProps<dh.Widget> & {
  // Might be loading a URI resolved widget...
  uri?: UriVariableDescriptor;
};

/**
 * A component for rendering a UI widget. This component is responsible for managing the widget data state and providing it
 * to the `WidgetHandler`, which will render the actual widget content.
 * @param props Props for the component which extend the basic widget component props with an optional `uri` for resolved widgets.
 * The `metadata` field of the props will be used as the widget descriptor if the `uri` is not provided.
 * @returns A JSX element representing the UI component, or null if the descriptor is not available.
 */
export function UIComponent(props: UIComponentProps): JSX.Element | null {
  const { metadata: widgetDescriptor, uri } = props;

  const dhId = useDhId();
  const [widgetData, setWidgetData] = usePersistentState<
    WidgetData | undefined
  >(undefined, { type: 'UIComponentWidgetData', version: 1 });

  const id = useMemo(
    () => dhId ?? widgetDescriptor?.id ?? nanoid(),
    [dhId, widgetDescriptor]
  );

  const handleDataChange = useCallback(
    (data: WidgetDataUpdate) => {
      setWidgetData(oldData => ({ ...oldData, ...data }));
    },
    [setWidgetData]
  );

  const [isWidgetReady, setIsWidgetReady] = useState(false);
  const handleStatusChange = useCallback((status: WidgetStatus) => {
    setIsWidgetReady(status.status === 'ready');
  }, []);

  // A widget nested in another, e.g. from a URI, saves its state with the content around it,
  // so it reports to the component filtering that content instead of filtering it itself
  const parentPendingContent = useContext(PendingContentContext);
  const isNested = parentPendingContent != null;
  usePendingContent(isNested && !isWidgetReady);
  const pendingContentTracker = usePendingContentTracker(!isWidgetReady);
  const persistentStateFilter = usePendingContentFilter(
    unclaimedEntryFilter,
    pendingContentTracker
  );
  // Nested, the enclosing content filters the provider, which also holds other content's state
  usePersistentStateFilter(isNested ? undefined : persistentStateFilter);

  const descriptor = uri ?? widgetDescriptor;
  if (descriptor == null) {
    throw new Error('No widget descriptor');
  }

  const renderEmptyDocument = useCallback(
    () => (
      // Single-panel or first-time-load case. Returning a fragment causes
      // `getRootChildren` to wrap it in a `DefaultPanelContent`, which renders
      // a `LoadingOverlay` while the widget status is `loading`.
      // eslint-disable-next-line react/jsx-no-useless-fragment
      <></>
    ),
    []
  );

  return (
    <PendingContentContext.Provider
      value={parentPendingContent ?? pendingContentTracker.pendingContent}
    >
      <WidgetHandler
        widgetDescriptor={descriptor}
        initialData={widgetData}
        onDataChange={handleDataChange}
        onStatusChange={handleStatusChange}
        renderEmptyDocument={renderEmptyDocument}
        id={id}
      />
    </PendingContentContext.Provider>
  );
}

export default UIComponent;
