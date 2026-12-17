# Pivot availability: feature-detecting the new `PivotService.getInstance` API

Status: **implemented** — capability probe (option 1) is live via
`probePivotServiceAvailable` in [probePivotServiceAvailable.ts](../src/probePivotServiceAvailable.ts),
used by the card gate, hydration, and the schema-change re-apply.
Owner context: pivot-builder plugin (`@deephaven/js-plugin-pivot-builder`)

## Background

The pivot-builder previously gated its **Pivot** card on CorePlus availability
alone (`isCorePlusDh(dh)` in [usePivotBuilderMiddlewareCore.tsx](../src/usePivotBuilderMiddlewareCore.tsx)).
Pivot creation goes through
`dh.coreplus.pivot.PivotService.getInstance(sourceTable)` →
`createPivotTable(...)` (see [pivotBuilderModel.ts](../src/pivotBuilderModel.ts),
`getPivotService` / `applyPivotConfig`).

The `getInstance` API changed in the iris repo:

- Commit `9aeb40d2a06` "Use the command resolver for create pivot"
- Commit `b140cc38b5c` "Bypass any.pack."
- File: `DhcInDhe/js-client/src/main/java/io/deephaven/web/coreplus/client/pivot/JsPivotService.java`
- New server-side piece: `DhcInDhe/pivot/module/.../PivotCommandResolver.java`

The new client derives the worker connection from **any** server object passed
to `getInstance` (e.g. the source table) and creates the service via the
server's pivot command resolver — no dedicated `PivotService` widget required.
The previous API could not create a service from an arbitrary source table.

## The problem

`isCorePlusDh(dh)` alone is too coarse. An **older CorePlus server** delivers an
older `PivotService` JS runtime whose `getInstance(table)` does **not** support
the command-resolver flow — so the Pivot card would appear enabled but pivot
creation would fail.

The runtime `dh.coreplus.pivot.*` API is delivered by the server, so behavior
depends on the connected server's version, not on the compile-time
`@deephaven-enterprise/jsapi-coreplus-types` the plugin builds against.

## Why structural feature-detection does not work

The JS `getInstance(object: ServerObject.Union)` signature is **identical**
old-vs-new; the change was internal behavior only. So:

- No new method / arg count / field to check.
- TS types are erased at runtime; the coreplus types are a module augmentation
  of `@deephaven/jsapi-types` (same `dh.Table`), so there is no distinct type.
- `CoreClient.getServerConfigValues()` exists, but the pivot change added **no
  dedicated capability flag** — a version-string comparison would be brittle.

## Compatibility model (new client runtime)

`createPivotTable` already degrades gracefully with the **new** client:

1. Tries the command-resolver path (no plugin widget needed).
2. On failure, falls back to the PivotService **plugin** path, locating a
   `PivotService` widget in the worker scope.

So with the new runtime API, pivots work against:

- new servers (command resolver), and
- old servers that publish a `PivotService` widget in scope (plugin fallback).

The only hard-broken case is an **old runtime API** (old server), where
`getInstance(table)` hits the "does not work yet"
`getObject("f/PivotServicePlugin")` path and rejects.

## Capability probe via `getInstance(sourceTable)` (implemented)

Behavior differs exactly where it matters:

- **New client:** `getInstance(table)` for a non-`PivotService` object returns
  `instanceFor(connection, null)` — a cached wrapper, **no RPC** → resolves cheaply.
- **Old client:** the same call rejects (broken plugin-ticket fetch).

Gate: Pivot is available iff
`isCorePlusDh(dh) && getInstance(sourceTable) resolves`. This is
`probePivotServiceAvailable(dh, table)` in
[probePivotServiceAvailable.ts](../src/probePivotServiceAvailable.ts); it resolves `false` rather
than rejecting so callers can gate UI directly.

The same probe is used at every point that decides whether a pivot may be built:

- **Sidebar card** — `usePivotBuilderMiddlewareCore` sets `pivotServiceStatus`
  to `'loading'` once the model is available, then `'ready'`/`'unavailable'`
  from the probe result. Non-CorePlus is `'unavailable'` immediately.
- **Hydration** — `makePivotModelTransform` probes before re-applying a
  persisted config, so a saved pivot on a worker without the capability
  derives down to rollup/totals instead of attempting a doomed build.
- **Schema-change re-apply** — `augmentPivotBuilderModel` probes before
  rebuilding when a returning column makes a hydrated `ui` pivot again and
  availability was never confirmed (DH-24792).

Notes:

- The probe is idempotent and free — `getInstance` caches the service per
  connection, so the probe _is_ the same call the first real pivot makes.
- It replaces the coarse `isCorePlusDh`-only gate with a true capability gate and
  is immune to the identical-signature problem.
- No timeout: on the new client the call resolves without an RPC, and on the
  old client it rejects as soon as the plugin-ticket fetch fails.

## Safety net (keep regardless of the gate)

Keep the existing `PIVOT_BUILDER_ERROR` recovery (revert to flat source + toast).
It covers the residual "old server, no `PivotService` in scope" case where the
probe passes but the build's command+plugin fallback both fail — worst case is a
graceful revert, never a hard crash.

## Options considered

1. **Capability probe via `getInstance(table)`** — robust, signature-agnostic,
   cheap. **Chosen.**
2. Version gate via `getServerConfigValues()` — works but brittle (no dedicated
   flag; hardcodes a version).
3. Optimistic `isCorePlusDh` gate + rely on recovery — simplest, but the card
   looks enabled and users can try-and-fail on old servers. (Previous behavior.)

## Relevant code

- Probe: [probePivotServiceAvailable.ts](../src/probePivotServiceAvailable.ts)
- Card gate: [usePivotBuilderMiddlewareCore.tsx](../src/usePivotBuilderMiddlewareCore.tsx) (`pivotServiceStatus`)
- Hydration gate: [makePivotModelTransform.ts](../src/makePivotModelTransform.ts)
- Service acquisition + build: [pivotBuilderModel.ts](../src/pivotBuilderModel.ts) (`getPivotService`, `applyPivotConfig`)
- Status context consumed by the sidebar: [PivotServiceContext.ts](../src/PivotServiceContext.ts), [CreatePivotPage.tsx](../src/CreatePivotPage.tsx)
