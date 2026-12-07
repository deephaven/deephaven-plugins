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
import {
  PendingContentContext,
  usePendingContent,
  usePendingContentTracker,
} from './PendingContentContext';
import usePendingContentFilter from './usePendingContentFilter';
import unclaimedEntryFilter from './UnclaimedEntryFilter';

const PANEL_ID = 'test-panel';
const unclaimedEntry: [string, PersistentState] = [
  `${PANEL_ID}/old::test`,
  { type: 'test', version: 1, state: 'old' },
];

function StateUser(): JSX.Element {
  const [state] = usePersistentState('current', { type: 'test', version: 1 });
  return <div>{state}</div>;
}

function PendingContent({ isPending }: { isPending: boolean }): null {
  usePendingContent(isPending);
  return null;
}

function Panel({
  ready,
  isPending,
}: {
  ready: boolean;
  isPending: boolean;
}): JSX.Element {
  const tracker = usePendingContentTracker(!ready);
  const filter = usePendingContentFilter(unclaimedEntryFilter, tracker);
  const { pendingContent } = tracker;
  return (
    <>
      <PersistentStateFilterView filter={filter} />
      <PendingContentContext.Provider value={pendingContent}>
        <StateUser />
        <PendingContent isPending={isPending} />
      </PendingContentContext.Provider>
    </>
  );
}

function renderPanel(
  onChange: jest.Mock,
  props: { ready: boolean; isPending: boolean }
) {
  const { ready, isPending } = props;
  const wrap = (element: JSX.Element) => (
    <FiberProvider>
      <PanelIdContext.Provider value={PANEL_ID}>
        <PersistentStateProvider
          initialState={[unclaimedEntry]}
          onChange={onChange}
        >
          {element}
        </PersistentStateProvider>
      </PanelIdContext.Provider>
    </FiberProvider>
  );
  const result = render(wrap(<Panel ready={ready} isPending={isPending} />));
  return {
    rerender: (next: { ready: boolean; isPending: boolean }) =>
      result.rerender(
        wrap(<Panel ready={next.ready} isPending={next.isPending} />)
      ),
  };
}

function lastSavedKeys(onChange: jest.Mock): string[] {
  return (onChange.mock.calls.at(-1)[0] as [string, unknown][]).map(
    ([key]) => key
  );
}

it('removes unclaimed state once the content is ready and nothing is pending', async () => {
  const onChange = jest.fn();
  renderPanel(onChange, { ready: true, isPending: false });
  await act(async () => undefined);

  expect(lastSavedKeys(onChange)).toEqual(['.::test']);
});

it('removes unclaimed state once the pending content loads', async () => {
  const onChange = jest.fn();
  const { rerender } = renderPanel(onChange, { ready: true, isPending: true });
  await act(async () => undefined);
  expect(lastSavedKeys(onChange)).toContain('./old::test');

  rerender({ ready: true, isPending: false });
  await act(async () => undefined);

  expect(lastSavedKeys(onChange)).toEqual(['.::test']);
});

it('keeps unclaimed state while the content is not ready', async () => {
  const onChange = jest.fn();
  renderPanel(onChange, { ready: false, isPending: false });
  await act(async () => undefined);

  onChange.mock.calls.forEach(([entries]) =>
    expect((entries as [string, unknown][]).map(([key]) => key)).toContain(
      './old::test'
    )
  );
});
