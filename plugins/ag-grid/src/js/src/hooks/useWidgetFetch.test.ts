import type { dh as DhType } from '@deephaven/jsapi-types';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useWidgetFetch } from './useWidgetFetch';

function createFetch(table: { close: jest.Mock }) {
  return jest.fn(
    async () =>
      ({
        type: 'deephaven.ag_grid.AgGrid',
        getDataAsString: () => '',
        exportedObjects: [{ fetch: async () => table }],
      }) as unknown as DhType.Widget
  );
}

describe('useWidgetFetch', () => {
  const dh = {} as typeof DhType;

  it('closes the table and stops returning it when fetching a new widget', async () => {
    const firstTable = { close: jest.fn() };
    const { result, rerender } = renderHook(
      ({ fetch }) => useWidgetFetch(dh, fetch),
      { initialProps: { fetch: createFetch(firstTable) } }
    );
    await waitFor(() => expect(result.current?.table).toBe(firstTable));

    let resolveFetch: (widget: DhType.Widget) => void = () => undefined;
    const pendingFetch = jest.fn(
      () =>
        new Promise<DhType.Widget>(resolve => {
          resolveFetch = resolve;
        })
    );
    rerender({ fetch: pendingFetch });

    expect(firstTable.close).toHaveBeenCalled();
    expect(result.current).toBeUndefined();

    const secondTable = { close: jest.fn() };
    await act(async () => {
      resolveFetch(await createFetch(secondTable)());
    });
    expect(result.current?.table).toBe(secondTable);
  });

  it('closes the table when unmounted', async () => {
    const table = { close: jest.fn() };
    const fetch = createFetch(table);
    const { result, unmount } = renderHook(() => useWidgetFetch(dh, fetch));
    await waitFor(() => expect(result.current?.table).toBe(table));

    unmount();

    expect(table.close).toHaveBeenCalled();
  });
});
