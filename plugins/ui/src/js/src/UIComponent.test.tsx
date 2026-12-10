import React from 'react';
import { act, render } from '@testing-library/react';
import {
  PanelIdContext,
  type PersistentState,
  PersistentStateProvider,
} from '@deephaven/dashboard';
import { FiberProvider } from '@deephaven/dashboard/dist/useFiber';
import UIComponent from './UIComponent';
import {
  type PendingContentContextValue,
  usePendingContentState,
} from './layout/PendingContentContext';
import PendingContentProvider from './layout/PendingContentProvider';
import { type WidgetHandlerProps } from './widget/WidgetHandler';

// The shared mock replaces usePersistentState with useState, but these tests need the saved state
jest.mock('@deephaven/plugin', () => jest.requireActual('@deephaven/plugin'));

let mockWidgetHandlerProps: WidgetHandlerProps;
jest.mock('./widget/WidgetHandler', () => ({
  __esModule: true,
  default: (props: WidgetHandlerProps) => {
    mockWidgetHandlerProps = props;
    return null;
  },
}));

const PANEL_ID = 'test-panel';
const descriptor = { name: 'test', type: 'deephaven.ui.Element' };
const unclaimedEntry: [string, PersistentState] = [
  `${PANEL_ID}/__main__.old_dashboard::NestedDashboardData`,
  { type: 'NestedDashboardData', version: 1, state: {} },
];

function renderComponent(onChange: jest.Mock) {
  return render(
    <FiberProvider>
      <PanelIdContext.Provider value={PANEL_ID}>
        <PersistentStateProvider
          initialState={[unclaimedEntry]}
          onChange={onChange}
        >
          <UIComponent
            metadata={descriptor}
            fetch={jest.fn()}
            __dhId={PANEL_ID}
          />
        </PersistentStateProvider>
      </PanelIdContext.Provider>
    </FiberProvider>
  );
}

function save() {
  act(() => {
    mockWidgetHandlerProps.onDataChange?.({ state: { count: Math.random() } });
  });
}

function lastSavedKeys(onChange: jest.Mock): string[] {
  return (onChange.mock.calls.at(-1)[0] as [string, unknown][]).map(
    ([key]) => key
  );
}

it('keeps unclaimed state until the widget is ready, then drops it', () => {
  const onChange = jest.fn();
  renderComponent(onChange);

  save();
  expect(lastSavedKeys(onChange)).toEqual([
    './__main__.old_dashboard::NestedDashboardData',
    '.::UIComponentWidgetData',
  ]);

  act(() => {
    mockWidgetHandlerProps.onStatusChange?.({ status: 'loading', descriptor });
  });
  save();
  expect(lastSavedKeys(onChange)).toContain(
    './__main__.old_dashboard::NestedDashboardData'
  );

  act(() => {
    mockWidgetHandlerProps.onStatusChange?.({ status: 'ready', descriptor });
  });
  save();
  expect(lastSavedKeys(onChange)).toEqual(['.::UIComponentWidgetData']);

  // A query restart shows an error, so nothing is dropped
  act(() => {
    mockWidgetHandlerProps.onStatusChange?.({
      status: 'error',
      descriptor,
      error: new Error('restarting'),
    });
  });
  save();
  expect(lastSavedKeys(onChange)).toContain(
    './__main__.old_dashboard::NestedDashboardData'
  );
});

it('reports to the enclosing content instead of filtering when nested', () => {
  const pending: { state: PendingContentContextValue | null } = { state: null };
  function PendingStateReader(): null {
    pending.state = usePendingContentState();
    return null;
  }
  const onChange = jest.fn();
  render(
    <FiberProvider>
      <PanelIdContext.Provider value={PANEL_ID}>
        <PersistentStateProvider
          initialState={[unclaimedEntry]}
          onChange={onChange}
        >
          <PendingContentProvider>
            <PendingStateReader />
            <UIComponent
              metadata={descriptor}
              fetch={jest.fn()}
              __dhId={PANEL_ID}
            />
          </PendingContentProvider>
        </PersistentStateProvider>
      </PanelIdContext.Provider>
    </FiberProvider>
  );
  expect(pending.state?.isPending()).toBe(true);

  act(() => {
    mockWidgetHandlerProps.onStatusChange?.({ status: 'ready', descriptor });
  });
  expect(pending.state?.isPending()).toBe(false);
  // The enclosing content filters the state, not the nested widget
  save();
  expect(lastSavedKeys(onChange)).toContain(
    './__main__.old_dashboard::NestedDashboardData'
  );
});
