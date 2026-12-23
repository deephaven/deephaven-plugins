# DH-24564 — Signal pending deephaven.ui event handlers

Requested by the Genesis risk team. Branch `callback-shimmer-effect` prototypes option 1.

## Problem

Event handlers run on the server. When a handler is slow (e.g. double-clicking a `ui.table` row filters other tables
and plots), nothing in the UI shows whether the event went through. Users can build their own indicator with
`ui.progress_circle` and state, but the handler has to set the state, and that state only reaches the client after a
render, so the indicator can't show until it's too late to help.

The ticket asks for out-of-the-box support, e.g. a `signal_event_handler` flag that changes the cursor while a handler
runs, on controls (buttons, pickers, …) as well as tables, possibly at a finer grain than one flag.

## Constraints

- Callbacks and renders run one at a time on a single Python thread shared by every widget on the server
  ([ElementMessageStream.py](../plugins/ui/src/deephaven/ui/object_types/ElementMessageStream.py) submits them to the
  `concurrent` executor, which deephaven-core backs with a one-thread pool). A slow handler delays every later event
  and render in every widget, so "pending" also covers time spent queued, possibly behind another widget's handler.
- The client only knows a handler finished when the JSON-RPC response arrives. On `main` it is sent before the
  re-render the handler triggered, so the UI can stop showing "pending" while still showing stale data.
- Most handlers are fast. An indicator must not flash on every click.
- Controlled components (`value=`/`selected_key=` from state) snap back to the old value until the server re-renders,
  which looks like the event was dropped.

## Options

### 1. Automatic per-component pending state (prototype)

Every server callback already returns a promise on the client. Track it per component and style the component while
any of its callbacks are unresolved. No API change and no opt-in.

- Server: hold each JSON-RPC response until after the render it triggered has been sent, so "resolved" means "the UI
  is up to date".
- Client: `usePendingProps` wraps function props, counts unresolved promises, and adds `ui-callback-pending`, which
  sets `cursor: progress`. After 150ms, so fast handlers never show it, a subtle neutral highlight travels around the
  border (around the input for fields). Open components with no border to draw on (links, radios, checkboxes, their
  groups and anything quiet) get a bar sliding underneath instead (`ui-callback-pending-open`), sized to the items.
- `useOptimisticValue` keeps the user's new selection shown on pickers, combo boxes, multi selects, radio groups,
  checkboxes and checkbox groups until the change resolves. The latest change wins.
- Covered: buttons, action/toggle/logic buttons, links, text/number/search/date/time fields, pickers, combo box,
  multi select, radio group, checkbox, checkbox group, and `ui.table` (the ticket's main example: press, double press
  and selection change handlers draw the ring just inside the table's edge). **Not covered yet:** switch, slider, tabs,
  list view, menus. Checkboxes inside a checkbox group only show the group's pending state.

Pros: works for every existing dashboard with no code changes; the signal sits where the user acted. Cons: always on;
the look is ours rather than the user's; every component type needs wiring.

### 2. Option 1 plus an opt-out / opt-in prop

Same mechanism, with a prop to control it, e.g. `show_pending: bool | None` on components, and a default set on
`ui.panel`/`ui.dashboard` or in a user setting. Answers the ticket's "more granular than one parameter". Decide whether
the default is on (option 1's behaviour) or off (the ticket's opt-in `signal_event_handler`).

### 3. Expose the pending state to Python

Let users render their own indicator, similar to React's `useTransition`:

- `is_pending` passed back into the component, or a hook such as `ui.use_pending(handler)` returning
  `(is_pending, wrapped_handler)`.
- Pending state has to come from the client (the server is blocked while the handler runs), so this needs a
  client-side re-render without a server round-trip, e.g. a `pending_fallback`/`pending_children` prop rendered by the
  client while pending.

Most flexible, but a bigger API and only helps users who write it. Better as a follow-up to option 1/2 than instead.

### 4. Widget- or panel-level busy indicator

Show one indicator for the whole widget while it has callbacks outstanding: a progress bar on the panel header, or
`cursor: progress` over the panel. The client knows this from outstanding callback promises (option 1's server change
makes them accurate).

Pros: covers tables and every other component at once, including callbacks not tied to a component (e.g. `use_effect`
work). Cons: doesn't say which control is pending; a busy panel bar may be missed.

### 5. Global cursor only (the ticket's suggestion)

Set `cursor: progress` on the document while any callback in a focused widget is pending. Cheapest, but the cursor is
easy to miss, isn't shown on touch devices or to screen readers, and gives no per-component signal.

## Recommendation

Ship option 1 with option 4 as the fallback for components that aren't wired yet, then decide on option 2's prop:

1. Land the server change (hold the JSON-RPC response until after the render). It's needed by every option and makes
   "resolved" mean the UI is current.
2. Land option 1 for the components already covered.
3. Tables: show the pending state for `on_row_press`, `on_row_double_press`, `on_cell_press`,
   `on_cell_double_press`, `on_column_press`, `on_column_double_press` and `on_selection_change`
   (`UITableMouseHandler`). Use `cursor: progress` over the grid plus the ring around the table, since there's no
   per-cell element to style.
4. Add the panel-level indicator (option 4) for anything else that is pending.
5. Add `aria-busy` on pending components for screen readers.
6. Gather feedback from Genesis before adding option 2's prop or option 3's API.

## Open questions

- Should a pending button also be disabled, to stop double submits? Today extra presses queue up.
- Default on or off? On helps everyone without code changes, but changes the look of existing dashboards.
- Should the ring show for focus/blur/key handlers, or only for user actions (press, change, submit)? Today any
  callback prop on the component counts.
- Do we want a timeout or "still working…" message for very long handlers?

## Testing

- Unit: `usePendingCallbacks`, `useOptimisticValue`, and the server holding responses until after the render
  (`test_element_message_stream.py`).
- E2E: a slow handler shows `ui-callback-pending` after the delay and clears afterwards, including when the handler
  raises; a fast handler never shows it; a controlled picker keeps the new value while pending.
- Manual: the examples script on the branch (buttons, fields, selections, queued callbacks).
