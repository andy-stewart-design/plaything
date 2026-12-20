# 002 — Pin a firmware fork and ship generated assets

**Status:** Accepted · [Architecture](../architecture.md)

## Decision

Maintain browser-facing firmware changes in the [SLOOP fork](https://github.com/andy-stewart-design/sloop-fm1). Plaything pins a revision at `vendor/sloop-fm1` using a [Git submodule](../../.gitmodules). Check the matching runtime assets into [packages/sloop/assets](../../packages/sloop/assets).

| Asset                | Source                                                                               |
| -------------------- | ------------------------------------------------------------------------------------ |
| `sloop-preview.wasm` | Firmware DSP and browser host compiled with Emscripten                               |
| `preview-worklet.js` | The fork’s browser audio adapter                                                     |
| `factory.json`       | [Native exporter](../../scripts/export-presets.c) using the firmware’s preset loader |

## Why

A sibling checkout made builds depend on one developer’s directory layout. Copying source into Plaything would obscure the relationship to upstream. Fetching the latest upstream revision would leave us without a stable source for our own changes.

Building everything on every app build would avoid committing generated files, but would require the firmware toolchain even for a UI edit. The pinned fork and packaged assets let ordinary development proceed without a firmware checkout.

## Consequences

The assets and submodule pin can drift. Edit the source, not the packaged copies. Follow the [rebuild and sync workflow](../../README.md#sloop-browser-firmware), verify the result, and push the fork commit before updating Plaything’s pin and matching assets together. This applies to worklet-only changes too.

The [sync script](../../scripts/sync-firmware.mjs) generates the catalog rather than maintaining a second set of preset definitions by hand. Selecting an engine and preset ID alone does not reproduce a factory sound: the preview also needs its parameter values and, for FM6, packed voice data.

## Revisit when

Asset churn or mismatched builds become a recurring problem. An automated regeneration check or versioned release artifacts could then justify their additional tooling.
