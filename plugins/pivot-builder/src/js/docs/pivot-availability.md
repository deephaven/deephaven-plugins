# Pivot availability

Owner context: pivot-builder plugin (`@deephaven/js-plugin-pivot-builder`)

The Pivot card, hydration of a saved config, and the schema-change re-apply all
need one fact: **can this worker build pivots?** The plugin does not try to
work it out. It asks the runtime once and uses the answer everywhere.

## The one call

`augmentPivotBuilderModel` calls
`dh.coreplus.pivot.PivotService.getInstance(sourceTable)` when it is created
and exposes the outcome as `pivotServiceAvailable: Promise<boolean>` on the
model (`false` on non-CorePlus workers, without calling anything). The same
cached promise is the service the first pivot build uses, so there is no
separate probe and no second round trip.

- `makePivotModelTransform` awaits `pivotServiceAvailable` before hydrating a
  persisted config and before publishing the model, so every later
  `applyPivotBuilderConfig` reads a settled value synchronously.
- `usePivotBuilderMiddlewareCore` maps the promise to the sidebar's
  `PivotServiceStatus` (`'loading'` until a builder model exists, then
  `'ready'` / `'unavailable'`).
- `applyPivotBuilderConfig` uses it to derive a `ui` config down to
  rollup/totals, or to salvage a legacy (no-`ui`) pivot as a rollup on its row
  keys or a totals row, when it is `false`.

## What `getInstance` must mean

The plugin relies on `getInstance(sourceTable)` resolving **iff the worker can
build pivots**. The runtime owns that check:

- An older runtime (pre pivot command resolver) rejects for any object that is
  not already a `PivotService` — correctly `false`.
- The current runtime should resolve only when the worker advertises pivot
  creation commands or has a `PivotService` in scope, and reject otherwise.
  See the pivot command resolver change in the iris repo (`JsPivotService`,
  `PivotCommandResolver`).

If the runtime resolves optimistically for a worker that then cannot build, the
plugin's only defence is the existing `PIVOT_BUILDER_ERROR` recovery (revert to
the last good config, or flat, with a toast). That is a config-error path, not
an availability path, so keep `getInstance` honest rather than adding guesses
here.

## Why not a structural or version check

`getInstance(object: ServerObject.Union)` has the same signature on old and new
runtimes, the types are a module augmentation of the same `dh.Table`, and the
server exposes no version flag the plugin could rely on. Asking the runtime is
the only check that cannot drift from the runtime.

## Relevant code

- Model: [pivotBuilderModel.ts](../src/pivotBuilderModel.ts) (`pivotServiceAvailable`, `getPivotService`, `applyPivotConfig`)
- Hydration: [makePivotModelTransform.ts](../src/makePivotModelTransform.ts)
- Sidebar status: [usePivotBuilderMiddlewareCore.tsx](../src/usePivotBuilderMiddlewareCore.tsx), [PivotServiceContext.ts](../src/PivotServiceContext.ts), [CreatePivotPage.tsx](../src/CreatePivotPage.tsx)
