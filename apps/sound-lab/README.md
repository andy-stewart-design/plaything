# Plaything Sound Lab

An interactive feasibility test for the [sound inventory](../../docs/research/sound-inventory.md). Play one instrument at a time through its own synthesis and effects. This is a research client, not another backend for `@plaything/instrument`.

## Try it

From the repository root, with Node 24 and the workspace dependencies installed:

```sh
pnpm --filter sound-lab dev
```

Use localhost or HTTPS in a browser with AudioWorklet and WebAssembly. No firmware toolchain or vendor checkout is needed to play or build the app.

1. Choose an instrument and one of its six sounds. Start with a low **Level** and click **Start audio**. There is no loudness matching. The same level can sound very different across instruments.
2. Play the white keys with **A S D F G H J K**, the black keys with **W E T Y U**, or use mouse or touch. Hold **C major** to send three notes. Octave and velocity apply to new attacks.
3. Try SLOOP **Supersaw**, LOOM **Dusty Pad** and PEAK **Super Wide**, first on a single key, then on a chord. Try **Reese** sounds two octaves lower. Release to hear tails. Change presets or press **Esc** to cut sound. **Stop audio** closes the session.

The selection is intentionally small. No two-slot comparison, catalog editor, MIDI, sequencing or persistence yet. [Phase 1 results](../../docs/research/sound-lab.md) cover real-time feasibility, not a listening verdict.

## How it runs

- **SLOOP 3** uses the public [Plaything API](../../packages/instrument/README.md) for live notes on track 1, with its own worklet, master and firmware. No transport is started.
- **LOOM-8** and **PEAK** use [separate C hosts](native/) and a [lab-only AudioWorklet](assets/reference.mjs). The browser compiles only the selected module. The processor instantiates it with the selected factory ID and reports ready after its first render. A preset change or panic creates a fresh reference instance, discarding all effect tails. Changing instruments closes the previous player.
- All paths request stereo at 44.1 kHz. The references expect 128-frame browser quanta. LOOM fills two quanta per native render to preserve its original return timing. No LOOM sample media or kits. PEAK runs its full eight-voice configuration serially, with arp latch disabled so key-up releases the sound.

## Verify and rebuild

```sh
pnpm --filter sound-lab test
pnpm --filter sound-lab build
```

The [tests](test/reference.test.mjs) exercise the actual reference processor and packaged WASM in Node with a stub port. For byte comparisons, compile the [LOOM](../../docs/research/loom.md) and [PEAK](../../docs/research/peak.md) research probes first, then pass absolute paths to the **native executables**:

```sh
LOOM_PROBE=/path/to/loom/probe PEAK_PROBE=/path/to/peak/probe pnpm --filter sound-lab test
```

For native changes only, use Bash, Python 3 and Emscripten with its Binaryen tools. From the root on a fresh checkout:

```sh
git submodule update --init vendor/fm1-loom vendor/peak-fm1
git -C vendor/fm1-loom submodule update --init base
git -C vendor/peak-fm1 submodule update --init fm1-base
pnpm --filter sound-lab references:build
```

Or set `LOOM_INCLUDE` and `PEAK_INCLUDE` to the `include/` directories from their respective pinned `fm1-base` revisions. They are **not** interchangeable. The scripts regenerate `assets/loom.wasm` and `assets/peak.wasm` only. Keep these files, the vendor pins, [sound IDs](src/sounds.ts) and [notices](public/NOTICES.txt) in sync. Normal builds never rebuild firmware.

## Distribution

Local research only for now. The Vite build includes [firmware credits](public/NOTICES.txt) and the four instrument notices, not a source archive. Before sharing binaries, supply version-matched source alongside them, including the pinned firmware and base headers, generator inputs, [empty LOOM sample metadata](../../docs/research/loom/samples.h), lab hosts and build scripts. The linked LOOM module is GPL-3.0-only even without the sample bank; see its [licensing inventory](../../vendor/fm1-loom/LICENSING.md). PEAK is MPL-2.0. Retain the covered source, licenses and attribution; verify provenance before distribution.
