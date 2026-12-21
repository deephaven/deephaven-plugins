import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { type useWidget } from '@deephaven/jsapi-bootstrap';
import { type dh } from '@deephaven/jsapi-types';
import { TestUtils } from '@deephaven/test-utils';
import { type PluginModuleMap, PluginsContext } from '@deephaven/plugin';
import { type Operation } from 'fast-json-patch';
import { CALLABLE_KEY } from '../elements/utils/ElementUtils';
import WidgetHandler, { type WidgetHandlerProps } from './WidgetHandler';
import { type DocumentHandlerProps } from './DocumentHandler';
import { byReference } from './ReferenceUtils';
import { type WidgetMessageEvent } from './WidgetTypes';
import { LEGACY_NAVIGATE_EVENT, NAVIGATE_EVENT } from '../events/Navigate';
import { CALLABLE_KEY, REFERENCE_KEY } from '../elements/utils/ElementUtils';
import {
  makeWidget,
  makeWidgetDescriptor,
  makeWidgetEventDocumentError,
  makeWidgetEventDocumentPatched,
  makeWidgetEventJsonRpcResponse,
  makeWidgetEventMethodEvent,
} from './WidgetTestUtils';

const mockApi = { Widget: { EVENT_MESSAGE: 'message' } };
const defaultWidgetWrapper: ReturnType<typeof useWidget> = {
  widget: TestUtils.createMockProxy<dh.Widget>({
    addEventListener: jest
      .fn(() => jest.fn().mockName('cleanup'))
      .mockName('addEventListener'),
    getDataAsString: jest.fn(() => ''),
    exportedObjects: [],
  }),
  error: null,
  api: jest.fn() as unknown as typeof dh,
};
let mockWidgetWrapper: ReturnType<typeof useWidget> = defaultWidgetWrapper;
jest.mock('@deephaven/jsapi-bootstrap', () => ({
  useApi: jest.fn(() => mockApi),
  useWidget: jest.fn(() => mockWidgetWrapper),
}));

function MockDocumentHandler(props: DocumentHandlerProps) {
  return <div>DocumentHandler</div>;
}
const mockDocumentHandler = jest.fn(MockDocumentHandler);
jest.mock(
  './DocumentHandler',
  () => (props: DocumentHandlerProps) => mockDocumentHandler(props)
);

function makeWidgetHandler({
  widgetDescriptor: widget = makeWidgetDescriptor(),
  onClose = jest.fn(),
  initialData = undefined,
  renderEmptyDocument = undefined,
  renderErrorDocument = undefined,
  onStatusChange = undefined,
  pluginsValue = new Map(),
}: Partial<WidgetHandlerProps> & {
  pluginsValue?: React.ProviderProps<PluginModuleMap | null>['value'];
} = {}): React.ReactElement {
  return (
    <PluginsContext.Provider value={pluginsValue}>
      <WidgetHandler
        id="test-widget-handler"
        widgetDescriptor={widget}
        onClose={onClose}
        initialData={initialData}
        renderEmptyDocument={renderEmptyDocument}
        renderErrorDocument={renderErrorDocument}
        onStatusChange={onStatusChange}
      />
    </PluginsContext.Provider>
  );
}

beforeEach(() => {
  mockWidgetWrapper = defaultWidgetWrapper;
  mockDocumentHandler.mockClear();
  // Undo any per-describe override so it does not leak into later tests.
  mockDocumentHandler.mockImplementation(MockDocumentHandler);
});

it('mounts and unmounts', async () => {
  const { unmount } = render(makeWidgetHandler());
  unmount();
});

it('updates the document when event is received', async () => {
  const widget = makeWidgetDescriptor();
  const cleanup = jest.fn();
  const mockAddEventListener = jest.fn(
    (() => cleanup) as dh.Widget['addEventListener']
  );
  const mockSendMessage = jest.fn();
  const initialData = { state: { fiz: 'baz' } };
  mockWidgetWrapper = {
    widget: makeWidget({
      addEventListener: mockAddEventListener,
      getDataAsString: jest.fn(() => ''),
      sendMessage: mockSendMessage,
    }),
    error: null,
    api: jest.fn() as unknown as typeof dh,
  };

  const { unmount } = render(
    makeWidgetHandler({ widgetDescriptor: widget, initialData })
  );
  // One listener for 'message', one for 'reconnect'
  expect(mockAddEventListener).toHaveBeenCalledTimes(2);
  expect(mockDocumentHandler).not.toHaveBeenCalled();

  // Verify setState was called with component state and appState
  expect(mockSendMessage).toHaveBeenCalledTimes(1);
  const setStatePayload = JSON.parse(
    mockSendMessage.mock.calls[0][0] as string
  );
  expect(setStatePayload.method).toBe('setState');
  expect(setStatePayload.params[0]).toMatchObject({
    ...initialData.state,
  });
  expect(setStatePayload.params[1]).toHaveProperty('url');
  expect(typeof setStatePayload.params[1].url).toBe('string');

  const listener = mockAddEventListener.mock.calls[0][1];

  // Send the initial document
  await act(async () => {
    // Respond to the setState call
    listener(makeWidgetEventJsonRpcResponse(0));
  });

  function testPatch(patch: Operation[], expected: Record<string, unknown>) {
    mockDocumentHandler.mockClear();
    act(() => {
      // Send an updated document event to the listener of the widget
      listener(makeWidgetEventDocumentPatched(patch));
    });
    expect(mockDocumentHandler).toHaveBeenCalledTimes(1);
    const [props] = mockDocumentHandler.mock.calls[0];
    expect(props.widget).toBe(widget);
    expect(props.initialData).toBe(initialData);
    expect(props.children).toStrictEqual(expected);
  }

  testPatch([{ op: 'add', path: '/foo', value: 'bar' }], { foo: 'bar' });

  testPatch([{ op: 'add', path: '/fiz', value: 'baz' }], {
    foo: 'bar',
    fiz: 'baz',
  });
  testPatch([{ op: 'remove', path: '/fiz' }], { foo: 'bar' });
  testPatch([{ op: 'replace', path: '/foo', value: 'boo' }], {
    foo: 'boo',
  });
  testPatch(
    [
      { op: 'add', path: '/bar', value: 'baz' },
      { op: 'replace', path: '/foo', value: 'zoo' },
    ],
    {
      foo: 'zoo',
      bar: 'baz',
    }
  );

  expect(cleanup).not.toHaveBeenCalled();
  unmount();
  // Both the 'message' and 'reconnect' listeners are cleaned up
  expect(cleanup).toHaveBeenCalledTimes(2);
});

it('resets the document and re-sends the last state when the widget reconnects', async () => {
  const widget = makeWidgetDescriptor();
  const mockAddEventListener = jest.fn((() =>
    jest.fn()) as dh.Widget['addEventListener']);
  const mockSendMessage = jest.fn();
  const initialData = { state: { count: 0 } };
  mockWidgetWrapper = {
    widget: makeWidget({
      addEventListener: mockAddEventListener,
      getDataAsString: jest.fn(() => ''),
      sendMessage: mockSendMessage,
    }),
    error: null,
    api: jest.fn() as unknown as typeof dh,
  };

  const { unmount } = render(
    makeWidgetHandler({ widgetDescriptor: widget, initialData })
  );

  const messageListener = mockAddEventListener.mock.calls.find(
    call => call[0] === 'message'
  )?.[1] as (event: WidgetMessageEvent) => void;
  const reconnectListener = mockAddEventListener.mock.calls.find(
    call => call[0] === 'reconnect'
  )?.[1] as () => void;

  // Respond to the initial setState, then send the initial document
  // containing a callable, along with the latest widget state
  await act(async () => {
    messageListener(makeWidgetEventJsonRpcResponse(0));
    messageListener(
      makeWidgetEventDocumentPatched(
        [
          { op: 'add', path: '/foo', value: 'bar' },
          { op: 'add', path: '/action', value: { [CALLABLE_KEY]: 'cb0' } },
        ],
        JSON.stringify({ count: 3 })
      )
    );
  });

  expect(mockDocumentHandler).toHaveBeenCalledTimes(1);
  const staleDocument = mockDocumentHandler.mock.calls[0][0]
    .children as unknown as {
    foo: string;
    action: unknown;
  };
  expect(typeof staleDocument.action).toBe('function');

  mockSendMessage.mockClear();
  mockDocumentHandler.mockClear();

  // The same widget object fires 'reconnect' after reopening its stream
  await act(async () => {
    reconnectListener();
  });

  // setState is re-sent with the last state received from the server
  expect(mockSendMessage).toHaveBeenCalledTimes(1);
  const setStatePayload = JSON.parse(
    mockSendMessage.mock.calls[0][0] as string
  );
  expect(setStatePayload.method).toBe('setState');
  expect(setStatePayload.params[0]).toMatchObject({ count: 3 });

  // The new stream renders from scratch: its from-empty patch must replace the
  // stale document instead of merging with it, and callables must not be reused
  await act(async () => {
    messageListener(makeWidgetEventJsonRpcResponse(1));
    messageListener(
      makeWidgetEventDocumentPatched([
        { op: 'add', path: '/action', value: { [CALLABLE_KEY]: 'cb0' } },
      ])
    );
  });

  expect(mockDocumentHandler).toHaveBeenCalledTimes(1);
  const freshDocument = mockDocumentHandler.mock.calls[0][0]
    .children as unknown as {
    action: unknown;
  };
  expect(Object.keys(freshDocument)).toEqual(['action']);
  expect(typeof freshDocument.action).toBe('function');
  expect(freshDocument.action).not.toBe(staleDocument.action);

  unmount();
});

it('updates the initial data only when widget has changed', async () => {
  const widget1 = makeWidgetDescriptor();
  const cleanup = jest.fn();
  const addEventListener = jest.fn(
    (() => cleanup) as dh.Widget['addEventListener']
  );
  const sendMessage = jest.fn();
  const onClose = jest.fn();
  const data1 = { state: { fiz: 'baz' } };
  const document1 = { foo: 'bar' };
  const patch1: Operation[] = [{ op: 'add', path: '/foo', value: 'bar' }];
  mockWidgetWrapper = {
    widget: makeWidget({
      addEventListener,
      getDataAsString: jest.fn(() => ''),
      sendMessage,
    }),
    error: null,
    api: jest.fn() as unknown as typeof dh,
  };

  const { rerender, unmount } = render(
    makeWidgetHandler({
      widgetDescriptor: widget1,
      initialData: data1,
      onClose,
    })
  );
  expect(addEventListener).toHaveBeenCalledTimes(2);
  expect(mockDocumentHandler).not.toHaveBeenCalled();
  // Verify setState was called with component state and appState
  const setStatePayload1 = JSON.parse(sendMessage.mock.calls[0][0] as string);
  expect(setStatePayload1.method).toBe('setState');
  expect(setStatePayload1.params[0]).toMatchObject({
    ...data1.state,
  });
  expect(setStatePayload1.params[1]).toHaveProperty('url');

  let listener = addEventListener.mock.calls[0][1];

  // Send the initial document
  await act(async () => {
    // Respond to the setState call
    listener(makeWidgetEventJsonRpcResponse(0));

    // Then send the initial document update
    listener(makeWidgetEventDocumentPatched(patch1));
  });

  expect(mockDocumentHandler).toHaveBeenCalledWith(
    expect.objectContaining({
      widget: widget1,
      children: document1,
      initialData: data1,
    })
  );

  const data2 = { state: { FIZ: 'BAZ' } };

  addEventListener.mockClear();
  mockDocumentHandler.mockClear();
  sendMessage.mockClear();

  // Re-render with just initial data change. It should not set the state again
  rerender(
    makeWidgetHandler({
      widgetDescriptor: widget1,
      initialData: data2,
      onClose,
    })
  );

  expect(sendMessage).not.toHaveBeenCalled();

  const widget2 = makeWidgetDescriptor();
  const document2 = { foo: 'bar', FOO: 'BAR' };
  const patch2: Operation[] = [{ op: 'add', path: '/FOO', value: 'BAR' }];
  mockWidgetWrapper = {
    widget: makeWidget({
      addEventListener,
      getDataAsString: jest.fn(() => ''),
      sendMessage,
    }),
    error: null,
    api: jest.fn() as unknown as typeof dh,
  };

  // Re-render with the widget descriptor changed, it should set the state with the updated data
  rerender(
    makeWidgetHandler({
      widgetDescriptor: widget2,
      initialData: data2,
      onClose,
    })
  );

  // Should have been called for both listeners when the widget was updated
  expect(cleanup).toHaveBeenCalledTimes(2);
  cleanup.mockClear();

  // eslint-disable-next-line prefer-destructuring
  listener = addEventListener.mock.calls[0][1];

  const setStatePayload2 = JSON.parse(sendMessage.mock.calls[0][0] as string);
  expect(setStatePayload2.method).toBe('setState');
  expect(setStatePayload2.params[0]).toMatchObject({
    ...data2.state,
  });
  expect(setStatePayload2.params[1]).toHaveProperty('url');
  expect(sendMessage).toHaveBeenCalledTimes(1);

  // Send the initial document
  await act(async () => {
    // Respond to the setState call
    listener(makeWidgetEventJsonRpcResponse(0));

    // Then send the initial document update
    listener(makeWidgetEventDocumentPatched(patch2));
  });

  expect(mockDocumentHandler).toHaveBeenCalledWith(
    expect.objectContaining({
      widget: widget1,
      children: document2,
      initialData: data2,
    })
  );

  expect(cleanup).not.toHaveBeenCalled();
  unmount();
  // Both the 'message' and 'reconnect' listeners are cleaned up
  expect(cleanup).toHaveBeenCalledTimes(2);
});

it('handles rendering widget error if widget is null (query disconnected)', async () => {
  const widget1 = makeWidgetDescriptor();
  const cleanup = jest.fn();
  const mockAddEventListener = jest.fn(
    (() => cleanup) as dh.Widget['addEventListener']
  );
  const sendMessage = jest.fn();
  const data1 = { state: { fiz: 'baz' } };
  const document1 = { foo: 'bar' };
  const patch1: Operation[] = [{ op: 'add', path: '/foo', value: 'bar' }];
  mockWidgetWrapper = {
    widget: makeWidget({
      addEventListener: mockAddEventListener,
      getDataAsString: jest.fn(() => ''),
      sendMessage,
    }),
    error: null,
    api: jest.fn() as unknown as typeof dh,
  };

  const { rerender, unmount } = render(
    makeWidgetHandler({
      widgetDescriptor: widget1,
      initialData: data1,
    })
  );
  expect(mockAddEventListener).toHaveBeenCalledTimes(2);
  expect(mockDocumentHandler).not.toHaveBeenCalled();
  const setStatePayloadErr = JSON.parse(sendMessage.mock.calls[0][0] as string);
  expect(setStatePayloadErr.method).toBe('setState');
  expect(setStatePayloadErr.params[0]).toMatchObject({
    ...data1.state,
  });
  expect(setStatePayloadErr.params[1]).toHaveProperty('url');

  const listener = mockAddEventListener.mock.calls[0][1];

  // Send the initial document
  await act(async () => {
    // Respond to the setState call
    listener(makeWidgetEventJsonRpcResponse(0));

    // Then send the initial document update
    listener(makeWidgetEventDocumentPatched(patch1));
  });

  expect(mockDocumentHandler).toHaveBeenCalledWith(
    expect.objectContaining({
      widget: widget1,
      children: document1,
      initialData: data1,
    })
  );

  mockAddEventListener.mockClear();
  mockDocumentHandler.mockClear();
  sendMessage.mockClear();

  mockWidgetWrapper = {
    widget: null,
    error: new Error('Test error'),
    api: null,
  };
  mockDocumentHandler.mockImplementation(props => (
    <div className="test-document-handler">{props.children}</div>
  ));

  rerender(
    makeWidgetHandler({
      widgetDescriptor: widget1,
      initialData: data1,
    })
  );

  expect(mockDocumentHandler).toHaveBeenCalledTimes(1);
  const [props] = mockDocumentHandler.mock.calls[0];
  expect(props.widget).toBe(widget1);
  expect(props.initialData).toBe(data1);
  expect(screen.getByText('Test error')).toBeVisible();

  unmount();
});

describe('renderErrorDocument', () => {
  beforeEach(() => {
    // Render children so the error document is visible in the DOM
    mockDocumentHandler.mockImplementation(props => (
      <div className="test-document-handler">{props.children}</div>
    ));
  });

  /**
   * Renders a widget, responds to the initial setState so the jsonClient is
   * ready, then returns the listener so the caller can dispatch further events.
   */
  async function setupReadyWidget(
    props: Partial<WidgetHandlerProps> = {}
  ): Promise<{
    listener: (event: WidgetMessageEvent) => void;
    unmount: () => void;
  }> {
    const mockAddEventListener = jest.fn((() =>
      jest.fn()) as dh.Widget['addEventListener']);
    mockWidgetWrapper = {
      widget: makeWidget({
        addEventListener: mockAddEventListener,
        getDataAsString: jest.fn(() => ''),
        sendMessage: jest.fn(),
      }),
      error: null,
      api: jest.fn() as unknown as typeof dh,
    };

    const { unmount } = render(makeWidgetHandler(props));

    const listener = mockAddEventListener.mock.calls[0][1];

    // Respond to the initial setState so the jsonClient is ready
    await act(async () => {
      listener(makeWidgetEventJsonRpcResponse(0));
    });

    return { listener, unmount };
  }

  it('reports status changes', async () => {
    // The empty document isn't renderable as children
    mockDocumentHandler.mockImplementation(MockDocumentHandler);
    const onStatusChange = jest.fn();
    const { listener, unmount } = await setupReadyWidget({ onStatusChange });
    expect(onStatusChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'loading' })
    );

    await act(async () => {
      listener(makeWidgetEventDocumentPatched([]));
    });
    expect(onStatusChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'ready' })
    );

    await act(async () => {
      listener(
        makeWidgetEventDocumentError({
          name: 'DocumentError',
          message: 'Something went wrong',
        })
      );
    });
    expect(onStatusChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'error' })
    );

    unmount();
  });

  it('renders the default WidgetErrorView on a document error', async () => {
    const { listener, unmount } = await setupReadyWidget();

    await act(async () => {
      listener(
        makeWidgetEventDocumentError({
          name: 'DocumentError',
          message: 'Something went wrong',
        })
      );
    });

    // The default error document is the WidgetErrorView
    expect(document.querySelector('.ui-widget-error-view')).toBeInTheDocument();
    expect(screen.getByText('Something went wrong')).toBeVisible();

    unmount();
  });

  it('uses a custom renderErrorDocument on a document error', async () => {
    const renderErrorDocument = jest.fn(() => (
      <div className="custom-error-document">Custom error</div>
    ));

    const { listener, unmount } = await setupReadyWidget({
      renderErrorDocument,
    });

    await act(async () => {
      listener(
        makeWidgetEventDocumentError({
          name: 'DocumentError',
          message: 'Something went wrong',
        })
      );
    });

    // The custom renderer is used with the parsed error
    expect(renderErrorDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'DocumentError',
        message: 'Something went wrong',
      })
    );
    expect(screen.getByText('Custom error')).toBeVisible();
    // The default WidgetErrorView should not be shown
    expect(
      document.querySelector('.ui-widget-error-view')
    ).not.toBeInTheDocument();

    unmount();
  });

  it('uses a custom renderErrorDocument when the widget is null (query disconnected)', async () => {
    const renderErrorDocument = jest.fn(() => (
      <div className="custom-error-document">Custom error</div>
    ));

    mockWidgetWrapper = {
      widget: null,
      error: new Error('Test error'),
      api: null,
    };

    const { unmount } = render(makeWidgetHandler({ renderErrorDocument }));

    expect(renderErrorDocument).toHaveBeenCalledWith(new Error('Test error'));
    expect(screen.getByText('Custom error')).toBeVisible();
    // The default WidgetErrorView should not be shown
    expect(
      document.querySelector('.ui-widget-error-view')
    ).not.toBeInTheDocument();

    unmount();
  });

  it('renders nothing when a custom renderErrorDocument returns null', async () => {
    const renderErrorDocument = jest.fn(() => null);

    mockWidgetWrapper = {
      widget: null,
      error: new Error('Test error'),
      api: null,
    };

    const { container, unmount } = render(
      makeWidgetHandler({ renderErrorDocument })
    );

    expect(renderErrorDocument).toHaveBeenCalledWith(new Error('Test error'));
    // Nothing is rendered and the document handler is not used
    expect(container).toBeEmptyDOMElement();
    expect(mockDocumentHandler).not.toHaveBeenCalled();

    unmount();
  });
});

/**
 * Helper to create a rendered widget with a listener ready to receive events.
 * Returns the listener, sendMessage mock, and unmount function.
 */
async function setupWidgetWithListener() {
  const widget = makeWidgetDescriptor();
  const cleanup = jest.fn();
  const mockAddEventListener = jest.fn(
    (() => cleanup) as dh.Widget['addEventListener']
  );
  const mockSendMessage = jest.fn();
  const initialData = { state: { test: 'value' } };
  mockWidgetWrapper = {
    widget: makeWidget({
      addEventListener: mockAddEventListener,
      getDataAsString: jest.fn(() => ''),
      sendMessage: mockSendMessage,
    }),
    error: null,
    api: jest.fn() as unknown as typeof dh,
  };

  const { unmount } = render(
    makeWidgetHandler({ widgetDescriptor: widget, initialData })
  );

  const listener = mockAddEventListener.mock.calls[0][1];

  // Respond to initial setState so the jsonClient is ready
  await act(async () => {
    listener(makeWidgetEventJsonRpcResponse(0));
  });

  // Clear mocks so we can assert on subsequent calls
  mockSendMessage.mockClear();

  return { listener, mockSendMessage, unmount };
}

describe('URL state sent separately', () => {
  it('sends setState with appState containing URL, and setUrlState on navigation', async () => {
    // Set up URL with query params
    const url = new URL('http://localhost/test?foo=bar&baz=qux');
    Object.defineProperty(window, 'location', {
      value: url,
      writable: true,
    });

    const widget = makeWidgetDescriptor();
    const mockSendMessage = jest.fn();
    const initialData = { state: { key: 'val' } };
    mockWidgetWrapper = {
      widget: makeWidget({
        addEventListener: jest.fn(() => jest.fn()),
        getDataAsString: jest.fn(() => ''),
        sendMessage: mockSendMessage,
      }),
      error: null,
      api: jest.fn() as unknown as typeof dh,
    };

    const { unmount } = render(
      makeWidgetHandler({ widgetDescriptor: widget, initialData })
    );

    // Only setState is called on init, with appState as second arg
    expect(mockSendMessage).toHaveBeenCalledTimes(1);
    const statePayload = JSON.parse(mockSendMessage.mock.calls[0][0] as string);
    expect(statePayload.method).toBe('setState');
    expect(statePayload.params[0]).toMatchObject({ key: 'val' });
    expect(statePayload.params[0]).not.toHaveProperty('__url');
    expect(statePayload.params[1]).toEqual({
      url: 'http://localhost/test?foo=bar&baz=qux',
    });

    unmount();

    // Reset location
    Object.defineProperty(window, 'location', {
      value: new URL('http://localhost/'),
      writable: true,
    });
  });
});

describe('navigate event handling', () => {
  let originalLocation: Location;

  beforeEach(() => {
    originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      value: new URL('http://localhost/app/widget/local/dashboard'),
      writable: true,
    });
    jest.spyOn(window.history, 'replaceState').mockImplementation(jest.fn());
    jest.spyOn(window.history, 'pushState').mockImplementation(jest.fn());
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
    });
    jest.restoreAllMocks();
  });

  it('uses replaceState by default', async () => {
    const { listener, unmount } = await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          queryParams: 'page=1',
        })
      );
    });

    expect(window.history.replaceState).toHaveBeenCalled();
    expect(window.history.pushState).not.toHaveBeenCalled();

    unmount();
  });

  it('handles the legacy event name', async () => {
    const { listener, unmount } = await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(LEGACY_NAVIGATE_EVENT, {
          queryParams: 'page=2&sort=name',
        })
      );
    });

    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/app/widget/local/dashboard?page=2&sort=name'
    );

    unmount();
  });

  it('uses pushState when replace=false', async () => {
    const { listener, unmount } = await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          queryParams: 'page=1',
          replace: false,
        })
      );
    });

    expect(window.history.pushState).toHaveBeenCalled();
    expect(window.history.replaceState).not.toHaveBeenCalled();

    unmount();
  });

  it('navigates with query params as string', async () => {
    const { listener, unmount } = await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          queryParams: 'page=2&sort=name',
        })
      );
    });

    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/app/widget/local/dashboard?page=2&sort=name'
    );

    unmount();
  });

  it('navigates with query params as string with ? prefix', async () => {
    const { listener, unmount } = await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          queryParams: '?foo=bar&baz=qux',
        })
      );
    });

    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/app/widget/local/dashboard?foo=bar&baz=qux'
    );

    unmount();
  });

  it('clears query params when empty string', async () => {
    Object.defineProperty(window, 'location', {
      value: new URL('http://localhost/app?existing=param'),
      writable: true,
    });

    const { listener, unmount } = await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          queryParams: '',
        })
      );
    });

    expect(window.history.replaceState).toHaveBeenCalledWith(null, '', '/app');

    unmount();
  });

  it('re-sends state to backend after navigation', async () => {
    const { listener, mockSendMessage, unmount } =
      await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          queryParams: 'page=2',
        })
      );
    });

    // setUrlState should have been called to sync URL state back to Python
    expect(mockSendMessage).toHaveBeenCalled();
    const calls = mockSendMessage.mock.calls.map((c: unknown[]) =>
      JSON.parse(c[0] as string)
    );
    const urlStateCall = calls.find(
      (c: { method: string }) => c.method === 'setUrlState'
    );
    expect(urlStateCall).toBeDefined();
    expect(typeof urlStateCall.params[0]).toBe('string');

    unmount();
  });

  it('handles multi-value query params in object form', async () => {
    const { listener, unmount } = await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          queryParams: 'tag=python&tag=java',
        })
      );
    });

    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/app/widget/local/dashboard?tag=python&tag=java'
    );

    unmount();
  });

  it('navigates with path', async () => {
    Object.defineProperty(window, 'location', {
      value: new URL(
        'http://localhost/app/widget/local/dashboard/-/old-page?q=1#sec'
      ),
      writable: true,
    });

    const { listener, unmount } = await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          path: '/new-page',
        })
      );
    });

    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/app/widget/local/dashboard/-/new-page'
    );

    unmount();
  });

  it('navigates with fragment', async () => {
    const { listener, unmount } = await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          fragment: 'section-2',
        })
      );
    });

    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/app/widget/local/dashboard#section-2'
    );

    unmount();
  });

  it('clears fragment when empty string', async () => {
    Object.defineProperty(window, 'location', {
      value: new URL('http://localhost/app/widget/local/dashboard#old-frag'),
      writable: true,
    });

    const { listener, unmount } = await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          fragment: '',
        })
      );
    });

    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/app/widget/local/dashboard'
    );

    unmount();
  });

  it('navigates with path, query params, and fragment', async () => {
    Object.defineProperty(window, 'location', {
      value: new URL('http://localhost/app/widget/local/dashboard/-/old'),
      writable: true,
    });

    const { listener, unmount } = await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          path: '/settings',
          queryParams: '?tab=1',
          fragment: 'top',
        })
      );
    });

    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/app/widget/local/dashboard/-/settings?tab=1#top'
    );

    unmount();
  });

  it('sends URL state after navigation', async () => {
    const { listener, mockSendMessage, unmount } =
      await setupWidgetWithListener();

    await act(async () => {
      listener(
        makeWidgetEventMethodEvent(NAVIGATE_EVENT, {
          path: '/page',
          queryParams: 'x=1',
          fragment: 'sec',
        })
      );
    });

    const calls = mockSendMessage.mock.calls.map((c: unknown[]) =>
      JSON.parse(c[0] as string)
    );
    const urlStateCall = calls.find(
      (c: { method: string }) => c.method === 'setUrlState'
    );
    expect(urlStateCall).toBeDefined();
    expect(typeof urlStateCall.params[0]).toBe('string');

    unmount();
  });
});

describe('popstate listener', () => {
  it('re-sends state on popstate event', async () => {
    const { mockSendMessage, unmount } = await setupWidgetWithListener();

    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    // setUrlState should have been called
    expect(mockSendMessage).toHaveBeenCalled();
    const calls2 = mockSendMessage.mock.calls.map((c: unknown[]) =>
      JSON.parse(c[0] as string)
    );
    const urlStateCall2 = calls2.find(
      (c: { method: string }) => c.method === 'setUrlState'
    );
    expect(urlStateCall2).toBeDefined();
    expect(typeof urlStateCall2.params[0]).toBe('string');

    unmount();
  });

  it('cleans up popstate listener on unmount', async () => {
    const removeEventListenerSpy = jest.spyOn(window, 'removeEventListener');

    const { unmount } = await setupWidgetWithListener();
    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith(
      'popstate',
      expect.any(Function)
    );

    removeEventListenerSpy.mockRestore();
  });
});

describe('event plugin handling', () => {
  async function setupWidgetWithPlugins(
    pluginsValue: PluginModuleMap
  ): Promise<{
    listener: (event: WidgetMessageEvent) => void;
    unmount: () => void;
  }> {
    const widget = makeWidgetDescriptor();
    const cleanup = jest.fn();
    const mockAddEventListener = jest.fn(
      (() => cleanup) as dh.Widget['addEventListener']
    );
    const initialData = { state: { test: 'value' } };
    mockWidgetWrapper = {
      widget: makeWidget({
        addEventListener: mockAddEventListener,
        getDataAsString: jest.fn(() => ''),
        sendMessage: jest.fn(),
      }),
      error: null,
      api: jest.fn() as unknown as typeof dh,
    };

    const { unmount } = render(
      makeWidgetHandler({ widgetDescriptor: widget, initialData, pluginsValue })
    );

    const listener = mockAddEventListener.mock.calls[0][1];

    await act(async () => {
      listener(makeWidgetEventJsonRpcResponse(0));
    });

    return { listener, unmount };
  }

  function makeEventPlugin(
    name: string,
    eventMapping: Record<string, (params: Record<string, unknown>) => void>
  ): PluginModuleMap {
    return new Map([
      [
        name,
        {
          name,
          type: 'ElementPlugin',
          mapping: {},
          eventMapping,
        },
      ],
    ]) as unknown as PluginModuleMap;
  }

  it('dispatches a custom event to a registered event plugin handler', async () => {
    const handler = jest.fn();
    const plugins = makeEventPlugin('test-event-plugin', {
      'test.event': handler,
    });

    const { listener, unmount } = await setupWidgetWithPlugins(plugins);

    await act(async () => {
      listener(makeWidgetEventMethodEvent('test.event', { foo: 'bar' }));
    });

    expect(handler).toHaveBeenCalledWith({ foo: 'bar' });

    unmount();
  });
});

describe('references sent with requests', () => {
  // A stand-in for a server object. Only its identity matters.
  const source = TestUtils.createMockProxy<dh.Widget>();

  /** Sends a document with one callable and returns the function the widget builds for it. */
  async function setupWithCallable() {
    const setup = await setupWidgetWithListener();
    act(() => {
      setup.listener(
        makeWidgetEventDocumentPatched([
          { op: 'add', path: '/onAction', value: { [CALLABLE_KEY]: 'cb0' } },
        ])
      );
    });
    const { calls } = mockDocumentHandler.mock;
    const document = calls[calls.length - 1][0].children as unknown as {
      onAction: (...args: unknown[]) => Promise<unknown>;
    };

    // The request is never answered; it is rejected when the widget unmounts.
    const call = (...args: unknown[]) =>
      act(async () => {
        document.onAction(...args).catch(() => undefined);
      });

    return { ...setup, call };
  }

  it('sends the references in the arguments of a callable', async () => {
    const { mockSendMessage, call, unmount } = await setupWithCallable();

    await call('label', { items: [byReference(source)] });

    const [payload, references] = mockSendMessage.mock.calls[0];
    expect(JSON.parse(payload).params).toEqual([
      'cb0',
      ['label', { items: [{ [REFERENCE_KEY]: 0 }] }],
    ]);
    expect(references).toEqual([source]);

    unmount();
  });

  it('sends no references when the arguments have none', async () => {
    const { mockSendMessage, call, unmount } = await setupWithCallable();

    await call('label', 1);

    expect(mockSendMessage.mock.calls[0][1]).toEqual([]);

    unmount();
  });

  it('does not carry references over to the next request', async () => {
    const { mockSendMessage, call, unmount } = await setupWithCallable();

    await call(byReference(source));
    await call('label');

    expect(mockSendMessage.mock.calls[0][1]).toEqual([source]);
    expect(mockSendMessage.mock.calls[1][1]).toEqual([]);

    unmount();
  });
});
