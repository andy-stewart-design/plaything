# Plaything

Plaything is a programmable music environment for the browser. The sequencer and sound check use the same [TypeScript instrument](packages/instrument/README.md), powered by SLOOP 3 firmware.

- [Sequencer](apps/sequencer/README.md): edit eight tracks in the grid or run JavaScript in the scratchpad. Each Run starts with a fresh `Score` named `thing`.
- [Sound check](apps/sound-check/README.md): audition synths and drum kits. After **Start audio**, `window.thing` is the live `Plaything` instance.
- [Sound Lab](apps/sound-lab/README.md): browse 551 synth presets from Plaything, LOOM-8 and PEAK, compare two at matched levels and save favourites. The two reference renderers are isolated from the instrument package.

Try this in the sequencer scratchpad:

```js
thing.set("bpm", 130);
const track = thing.track(1);
track.set({ level: 80, sends: { reverb: 50, delay: 40 } });
const synth = track.instrument("synth");
synth.engine("jacquard", "Jacquard");
synth.step(0).note(60, { duration: 4 });
```

For standalone code, import `Score` and `Plaything` from `@plaything/instrument`. See the [instrument vision](docs/instrument-vision.md), [API reference](docs/typescript-api.md), [architecture and decisions](docs/architecture.md) and [research](docs/research/README.md).

## Development

Use Node 24 and the pnpm version pinned in `package.json`. The apps and package tests use checked-in assets; no firmware checkout or compiler is needed.

```sh
pnpm install --frozen-lockfile
pnpm --filter sequencer dev    # or: sound-check, sound-lab
```

## Verification

```sh
pnpm check
pnpm lint
pnpm --filter @plaything/instrument test
pnpm --filter sequencer exec node --test test/scratchpad.test.ts
pnpm --filter sound-lab test
pnpm build
```

See the [sequencer manual checks](docs/sequencer-manual-tests.md) for listening and interaction tests.

## Firmware

The [SLOOP 3 fork](https://github.com/andy-stewart-design/sloop3-fm1) is pinned at `vendor/sloop3-fm1`. Edit the [browser host and worklet](vendor/sloop3-fm1/browser/README.md) or [catalog exporter](scripts/export-presets.c), not the [packaged assets](packages/instrument/assets/).

For firmware work, install Python 3, a native C compiler and Emscripten (`CC` and `EMCC` override the defaults). From the repository root:

```sh
git submodule update --init vendor/sloop3-fm1  # fresh checkout only
pnpm firmware:build
pnpm firmware:sync
pnpm firmware:test
```

- **Build** compiles the DSP, sequencer, browser adapter and embedded samples into `vendor/sloop3-fm1/build/browser/sloop3.wasm`.
- **Sync** exports the catalog from the same source and copies it alongside the WASM, worklet, licenses and credits. A worklet-only change needs sync and test, not a new WASM build.
- **Test** checks the packaged files against the build and a fresh catalog without overwriting them, compares native and WASM audio, and exercises Jacquard, the worklet and score swaps.

Publish the firmware commit in the **fork first**, then update the submodule pin and matching assets together in Plaything. When distributing an app, provide the corresponding source and ship all four notices from `packages/instrument/assets/` alongside the build. The sequencer and sound check do not copy those files automatically. Sound Lab includes the notices and has [additional source requirements](apps/sound-lab/README.md#distribution). For example, after `pnpm build`:

```sh
cp packages/instrument/assets/*.txt apps/sequencer/dist/
cp packages/instrument/assets/*.txt apps/sound-check/dist/
```
