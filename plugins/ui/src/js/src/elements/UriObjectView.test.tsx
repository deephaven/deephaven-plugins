import React from 'react';
import { act, render } from '@testing-library/react';
import {
  PanelIdContext,
  type PersistentState,
  PersistentStateFilterView,
  PersistentStateProvider,
  usePersistentState,
} from '@deephaven/dashboard';
import { FiberProvider } from '@deephaven/dashboard/dist/useFiber';
import { type useWidget } from '@deephaven/jsapi-bootstrap';
import { PluginsContext } from '@deephaven/plugin';
import UriObjectView from './UriObjectView';
import {
  PendingContentContext,
  usePendingContentTracker,
} from '../layout/PendingContentContext';
import usePendingContentFilter from '../layout/usePendingContentFilter';
import unclaimedEntryFilter from '../layout/UnclaimedEntryFilter';

let mockWidgetWrapper: ReturnType<typeof useWidget>;
jest.mock('@deephaven/jsapi-bootstrap', () => ({
  ...jest.requireActual('@deephaven/jsapi-bootstrap'),
  useWidget: jest.fn(() => mockWidgetWrapper),
}));

// The loading spinner uses animations jsdom doesn't have
jest.mock('@deephaven/components', () => ({
  ...jest.requireActual('@deephaven/components'),
  LoadingOverlay: () => null,
}));

const PANEL_ID = 'test-panel';
// Saved by the widget at the URI, which no component claims until it loads
const savedEntry: [string, PersistentState] = [
  `${PANEL_ID}/uri::NestedState`,
  { type: 'NestedState', version: 1, state: 'saved' },
];

function StateUser(): JSX.Element {
  const [state] = usePersistentState('current', { type: 'test', version: 1 });
  return <div>{state}</div>;
}

/** Filters unclaimed state like a ready panel, holding the URI widget */
function ReadyPanelContent(): JSX.Element {
  const tracker = usePendingContentTracker();
  const filter = usePendingContentFilter(unclaimedEntryFilter, tracker);
  const { pendingContent } = tracker;
  return (
    <>
      <PersistentStateFilterView filter={filter} />
      <PendingContentContext.Provider value={pendingContent}>
        <StateUser />
        <UriObjectView uri="dh://test/uri" __dhId={`${PANEL_ID}/uri`} />
      </PendingContentContext.Provider>
    </>
  );
}

/** Renders a ready panel holding the URI widget, and returns the keys of every write */
async function renderInReadyPanel(
  widgetWrapper: ReturnType<typeof useWidget>
): Promise<string[][]> {
  mockWidgetWrapper = widgetWrapper;
  const onChange = jest.fn();
  render(
    <FiberProvider>
      <PluginsContext.Provider value={new Map()}>
        <PanelIdContext.Provider value={PANEL_ID}>
          <PersistentStateProvider
            initialState={[savedEntry]}
            onChange={onChange}
          >
            <ReadyPanelContent />
          </PersistentStateProvider>
        </PanelIdContext.Provider>
      </PluginsContext.Provider>
    </FiberProvider>
  );
  await act(async () => undefined);
  return onChange.mock.calls.map(([entries]) =>
    (entries as [string, unknown][]).map(([key]) => key)
  );
}

it.each([
  { name: 'loading', widgetWrapper: { widget: null, api: null, error: null } },
  {
    name: 'failed to load',
    widgetWrapper: { widget: null, api: null, error: new Error('restarting') },
  },
])(
  'keeps the saved state of a widget that has $name',
  async ({ widgetWrapper }) => {
    const writes = await renderInReadyPanel(
      widgetWrapper as unknown as ReturnType<typeof useWidget>
    );

    expect(writes.length).toBeGreaterThan(0);
    writes.forEach(keys => expect(keys).toContain('./uri::NestedState'));
  }
);
