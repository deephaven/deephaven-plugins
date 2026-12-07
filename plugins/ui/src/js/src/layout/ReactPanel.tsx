import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import ReactDOM from 'react-dom';
import { nanoid } from 'nanoid';
import {
  LayoutUtils,
  PanelEvent,
  PanelIdContext,
  useLayoutManager,
  useListener,
  type PersistentState,
  PersistentStateFilterView,
  PersistentStateProvider,
  usePanelId as useLayoutPanelId,
} from '@deephaven/dashboard';
import {
  View,
  type ViewProps,
  Flex,
  type FlexProps,
  LoadingOverlay,
} from '@deephaven/components';
import Log from '@deephaven/log';
import PortalPanel from './PortalPanel';
import { type ReactPanelControl, useReactPanel } from './ReactPanelManager';
import { type ElementIdProps, type ReactPanelProps } from './LayoutUtils';
import { useParentItem } from './ParentItemContext';
import { ReactPanelContext, usePanelId } from './ReactPanelContext';
import { usePortalPanelManager } from './PortalPanelManagerContext';
import { getPanelKey, usePanelKeyScope } from './PanelKeyScopeContext';
import ReactPanelErrorBoundary from './ReactPanelErrorBoundary';
import useWidgetStatus from './useWidgetStatus';
import {
  PendingContentContext,
  usePendingContentTracker,
} from './PendingContentContext';
import usePendingContentFilter from './usePendingContentFilter';
import unclaimedEntryFilter from './UnclaimedEntryFilter';
import WidgetErrorView from '../widget/WidgetErrorView';
import { NestedPanelError } from '../errors';

const log = Log.module('@deephaven/js-plugin-ui/ReactPanel');

interface Props
  extends ReactPanelProps,
    ElementIdProps,
    Pick<
      ViewProps,
      | 'backgroundColor'
      | 'padding'
      | 'paddingTop'
      | 'paddingBottom'
      | 'paddingStart'
      | 'paddingEnd'
      | 'paddingX'
      | 'paddingY'
      | 'overflow'
      | 'UNSAFE_style'
      | 'UNSAFE_className'
    >,
    Pick<
      FlexProps,
      | 'wrap'
      | 'direction'
      | 'justifyContent'
      | 'alignContent'
      | 'alignItems'
      | 'gap'
      | 'rowGap'
      | 'columnGap'
    > {}

/**
 * Adds and tracks a panel to the GoldenLayout. When the child element is updated, the contents of the panel will also be updated. When unmounted, the panel will be removed.
 * Will trigger an `onOpen` when the portal is opened, and `onClose` when closed.
 * Note that because the `PortalPanel` will be saved with the GoldenLayout config, it's possible there is already a panel that exists with the same ID.
 * In that case, the existing panel will be re-used.
 */
function ReactPanel({
  // Apply the same defaults as panel.py
  // but also defined here, incase the panel
  // is being implicitly created
  children,
  title,
  __dhKey,
  __dhId,
  backgroundColor,
  direction = 'column',
  wrap,
  overflow = 'auto',
  justifyContent,
  alignContent,
  alignItems = 'start',
  gap = 'size-100',
  rowGap,
  columnGap,
  padding = 'size-100',
  paddingTop,
  paddingBottom,
  paddingStart,
  paddingEnd,
  paddingX,
  paddingY,
  UNSAFE_style,
  UNSAFE_className,
}: Props): JSX.Element | null {
  const layoutManager = useLayoutManager();
  const panelKey = getPanelKey(usePanelKeyScope(), __dhKey);
  const {
    metadata,
    onClose,
    onOpen,
    isOpen,
    panelId,
    onDataChange,
    getInitialData,
  } = useReactPanel(panelKey);
  const portalManager = usePortalPanelManager();
  const portal = portalManager.get(panelId);
  const panelTitle =
    title ?? (typeof metadata === 'string' ? metadata : metadata?.name ?? '');
  const [resetData, setResetData] = useState<{
    panelId: string;
    data: PersistentState[];
  }>();
  // A placeholder reused for the document's panel can change id, so read the data for the current id
  const initialData =
    resetData?.panelId === panelId
      ? resetData.data
      : (getInitialData() as PersistentState[]);
  const onErrorReset = useCallback(() => {
    // Not EMPTY_ARRAY, because we always want to trigger a re-render
    // in case a panel is reloaded and errors again
    setResetData({ panelId, data: [] });
  }, [panelId]);

  // Tracks whether the panel is open and that we have emitted the onOpen event
  const isPanelOpenRef = useRef(false);
  // If there is already a portal that exists, then we're rehydrating from a dehydrated state
  // Initialize the `openedWidgetRef` accordingly on initialization
  const openedMetadataRef = useRef<ReactPanelControl['metadata']>(
    portal == null ? undefined : metadata
  );
  // Title last set on the layout item. Starts unset so a rehydrated item with a stale title is renamed, even to ''.
  const prevPanelTitleRef = useRef<string>();

  // We want to regenerate the key every time the metadata changes, so that the portal is re-rendered
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const contentKey = useMemo(() => nanoid(), [metadata]);

  const parent = useParentItem();
  const layoutPanelId = useLayoutPanelId();
  // If we're opening these panels at the top level, they should be closable.
  // We may make this settable as a prop on the panel in the future
  const isClosable = layoutPanelId == null;
  const contextPanelId = usePanelId();
  if (contextPanelId != null) {
    throw new NestedPanelError(
      'ui.panel must be a top-level component or used within a dashboard layout.'
    );
  }
  const { eventHub, root } = layoutManager;
  const widgetStatus = useWidgetStatus();
  // Placeholders shown before the document is ready don't have the panel's title
  const isDocumentReady = widgetStatus.status === 'ready';
  // Removes saved state no component claims, once this panel and anything in it that loads on its own are ready
  const pendingContentTracker = usePendingContentTracker(!isDocumentReady);
  const persistentStateFilter = usePendingContentFilter(
    unclaimedEntryFilter,
    pendingContentTracker
  );

  useEffect(
    () => () => {
      if (isPanelOpenRef.current) {
        isPanelOpenRef.current = false;
        onClose();
        // React runs every cleanup in a commit before any new effect, so wait for a panel replacing this one
        queueMicrotask(() => {
          if (isOpen()) {
            // The replacing panel took over the layout item, keeping its place
            return;
          }
          log.debug('Closing panel', panelId);
          const config = { id: panelId };
          if (isClosable) {
            LayoutUtils.closeComponent(root, config);
          } else {
            // `close` is a no-op for panels that aren't closable, e.g. panels in a nested dashboard
            const stack = LayoutUtils.getStackForConfig(root, config);
            LayoutUtils.getContentItemInStack(stack, config)?.remove();
          }
        });
      }
    },
    [isClosable, isOpen, onClose, panelId, root]
  );

  const handlePanelClosed = useCallback(
    (closedPanelId: string) => {
      if (closedPanelId === panelId && isPanelOpenRef.current) {
        log.debug('Panel closed', panelId);
        isPanelOpenRef.current = false;
        onClose();
      }
    },
    [onClose, panelId]
  );

  useListener(eventHub, PanelEvent.CLOSED, handlePanelClosed);

  useEffect(
    /**
     * Opens a panel in the layout if necessary. There are a few cases this is triggered:
     * 1. Panel has not been opened yet: we need to open the panel in this case.
     * 2. Panel metadata changes: we need to update the panel with the new metadata, show the panel in its current stack,
     *    and refresh the content with new state.
     * 3. Widget is being re-hydrated: we need to check if the panel ID is already open, and then use that existing portal.
     *    We don't need to focus in this case, as this is when a whole dashboard is being re-hydrated - not when the user is
     *    opening this widget in particular.
     */
    function openIfNecessary() {
      if (!isPanelOpenRef.current) {
        if (!onOpen()) {
          // Another open panel has this key. `useReactPanel` gives this one a new id, which re-runs this effect.
          return;
        }
        isPanelOpenRef.current = true;
      }

      const itemConfig = { id: panelId };
      // We check if we have an existing stack with this panel ID. Check from the root though,
      // as the user may have moved the panel to a different stack, and we want to find it regardless
      // of where it is in the layout.
      const existingStack = LayoutUtils.getStackForConfig(root, itemConfig);
      if (existingStack == null) {
        const config = {
          type: 'react-component' as const,
          component: PortalPanel.displayName,
          props: { metadata },
          title: panelTitle,
          id: panelId,
          isClosable,
        };

        // If we didn't find it, we still want to open it in the same place in the layout as before (parent stack) instead of opening at the root.
        // Walk up from parent, tracking the topmost item seen, to determine in one pass whether the parent
        // is detached and, if so, which ancestor to re-add. Re-adding the topmost detached ancestor (e.g. a
        // row containing multiple stacks) better preserves the layout and ensures stack headers are rendered.
        // Skip this when the parent is the root itself (no parent)
        if (parent !== root) {
          let topDetached: typeof parent = parent;
          let currentParent: typeof parent | null = parent.parent;
          while (currentParent != null && currentParent !== root) {
            topDetached = currentParent;
            currentParent = currentParent.parent;
          }
          if (currentParent === null) {
            // currentParent reached null without hitting root, so the parent is detached.
            // Root can only have one direct child (a row/column container), so add to that instead.
            const rootChild =
              root.contentItems.length > 0 ? root.contentItems[0] : root;
            rootChild.addChild(topDetached);
          }
        }
        LayoutUtils.openComponent({ root: parent, config });
        prevPanelTitleRef.current = panelTitle;
        log.debug('Opened panel', panelId, config);
      } else if (
        openedMetadataRef.current != null &&
        openedMetadataRef.current !== metadata
      ) {
        // The panel already exists and its metadata has changed, so bring it to
        // the front of its stack. We intentionally skip this when there is no
        // previously-seen metadata (`openedMetadataRef.current == null`), which
        // is the case when a whole dashboard is being rehydrated - stealing the
        // active item then would clobber the persisted active tab.
        const contentItem = LayoutUtils.getContentItemInStack(
          existingStack,
          itemConfig
        );
        if (contentItem != null) {
          existingStack.setActiveContentItem(contentItem);
        }
      }

      openedMetadataRef.current = metadata;

      if (isDocumentReady && prevPanelTitleRef.current !== panelTitle) {
        prevPanelTitleRef.current = panelTitle;
        // Renaming always emits a layout change, so skip it when the saved title is already current
        const contentItem = LayoutUtils.getContentItemInStack(
          existingStack,
          itemConfig
        );
        if (contentItem?.config.title !== panelTitle) {
          LayoutUtils.renameComponent(root, itemConfig, panelTitle);
        }
      }
    },
    [
      isClosable,
      isDocumentReady,
      parent,
      metadata,
      onOpen,
      panelId,
      panelTitle,
      root,
    ]
  );

  let renderedChildren: React.ReactNode;
  if (widgetStatus.status === 'loading') {
    renderedChildren = <LoadingOverlay />;
  } else if (widgetStatus.status === 'error') {
    renderedChildren = <WidgetErrorView error={widgetStatus.error} />;
  } else {
    renderedChildren = children;
  }

  return portal
    ? ReactDOM.createPortal(
        <ReactPanelContext.Provider value={panelId}>
          <PanelIdContext.Provider value={panelId}>
            <View
              height="100%"
              width="100%"
              backgroundColor={backgroundColor}
              padding={padding}
              paddingTop={paddingTop}
              paddingBottom={paddingBottom}
              paddingStart={paddingStart}
              paddingEnd={paddingEnd}
              paddingX={paddingX}
              paddingY={paddingY}
              overflow={overflow}
              UNSAFE_style={UNSAFE_style}
              UNSAFE_className={
                UNSAFE_className == null
                  ? 'dh-react-panel'
                  : `${UNSAFE_className} dh-react-panel`
              }
            >
              <Flex
                UNSAFE_className="dh-inner-react-panel"
                wrap={wrap}
                direction={direction}
                justifyContent={justifyContent}
                alignContent={alignContent}
                alignItems={alignItems}
                gap={gap}
                rowGap={rowGap}
                columnGap={columnGap}
              >
                <ReactPanelErrorBoundary onReset={onErrorReset}>
                  {/**
                   * Don't render the children if there's an error with the widget. If there's an error with the widget, we can assume the children won't render properly,
                   * but we still want the panels to appear so things don't disappear/jump around.
                   */}
                  {/* It only reads `initialState` and `keyRoot` on mount, so remount when a reused panel changes either */}
                  <PersistentStateProvider
                    key={JSON.stringify([panelId, __dhId])}
                    initialState={initialData}
                    onChange={onDataChange}
                    keyRoot={__dhId}
                  >
                    <PersistentStateFilterView filter={persistentStateFilter} />
                    <PendingContentContext.Provider
                      value={pendingContentTracker.pendingContent}
                    >
                      {renderedChildren ?? null}
                    </PendingContentContext.Provider>
                  </PersistentStateProvider>
                </ReactPanelErrorBoundary>
              </Flex>
            </View>
          </PanelIdContext.Provider>
        </ReactPanelContext.Provider>,
        portal,
        contentKey
      )
    : null;
}

export default ReactPanel;
