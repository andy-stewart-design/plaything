# Plaything handoff

**Phase D is ready for listening; do not start Phase E.** Sound Lab **Runtime A/B → Dry · one part / Full · one part** offers all 22 SLOOP ANALOG presets plus browser INIT. Start with 808 DIRTY and ACID 303 for bass articulation, then WOBBLE and PAN FLUTE for modulation. The [scripted bank check](research/integrated-runtime.md#analog-phase-d) matched Dry and Full. Andy liked Phase C. Presets’ Matched boost explains the apparent level difference. Full now has **Raw / Matched** using the same preset and saved trims as Presets. Live preset selection swaps both histories and replays held notes without stopping audio; old returns are cut. Stop only to change graphs. **Esc** stops and clears held notes. The three-part mixed-engine Dry comparison is still separate. Check in at every phase boundary; the [production change](decisions/015-plaything-native-runtime.md) remains proposed.

## Before touching the checkout

The runtime investigation used `sound-lab-2` at `409b74b` with the LOOM, SLOOP and PEAK control updates. Recheck before changing anything.

```sh
cd /Users/andy/Documents/Development/plaything
git status -sb -uall
git log -4 --oneline
git ls-tree HEAD vendor/
git submodule status
for d in vendor/*; do git -C "$d" status -sb -uall; done
```

- Andy handles staging, commits and pushes in GitHub Desktop. Don't do those unless asked. Don't reset, clean or update submodules over local changes. If changing a fork, Andy publishes it before updating the parent gitlink and matching assets.
- Use Node 24 via `fnm exec --using=24` and the repo's pinned pnpm. **Ask before starting a dev or preview server.** Andy prefers to listen and test manually. Muted, serverless browser checks are fine.
- Read [AGENTS.md](../AGENTS.md), the [research index](research/README.md), [instrument vision](instrument-vision.md) and [architecture and ADR index](architecture.md). Research is evidence; the vision is direction; accepted ADRs are decisions. Ask about material tradeoffs one at a time.

## Current direction

- Keep browsing, A/B, live keyboard, touch and MIDI, fixed matching, annotations, native editing and variations. **Don't bring back sequencing, capture or a separate effects comparison workflow.** Andy plays the sounds himself.
- Use **Runtime A/B**: A is three original dry voices in separate WASM instances; B is three parts in one runtime. Compare each solo, then **Hear mix**. Listen for differences on held edits, releases and replacement. This is not processed preset parity. Rayon currently replaces stolen voices without a fade. Keep the current instrument and Sound Lab references working. Don't build the entire modulation system or replace the sequencer first.
- For listening, see the [native control audit and guides](research/sound-lab-controls.md). The persistent live effects rack for the monitored instrument remains future work. Preserve existing sound processing and bypasses. Sharing code doesn't require sharing state or moving an effect to a different point in the signal path. In Plaything, distinguish sound-owned processing, user-added track inserts and shared returns with individual sends. No production routing API is settled.
- Treat the lab UI and audition wiring as disposable. Keep DSP, parameter metadata and native control paths usable independently of that UI. Follow the [production boundary](#production-boundary) below.

## Reorient by playing it

See the [Sound Lab guide](../apps/sound-lab/README.md). On Andy's machine, `pnpm --filter sound-lab dev` is the manual start command. No compiler or firmware checkout is needed for ordinary app builds.

1. Start audio at low **Level**. The initial pair is LOOM Knit `dirty reese` and PEAK `REESE`. Drop two octaves, hold a key, and switch with **1** / **2**. Switching changes only what you hear. Loading a result replaces the monitored slot and replays held notes there; the other slot keeps sounding. **Esc** cuts both.
2. Compare **Matched** with **Raw**. Raw keeps the current processing; it is **not dry**. Dirty Reese measured about 14.5 dB below PEAK Reese before matching. Fixed trims are +3.84 and −10.67 dB respectively. **Fine trim** adds a saved correction by ear. Level is independent. Don't flatten velocity or dynamics with automatic gain riding. See [calibration method and limits](../apps/sound-lab/CALIBRATION.md).
3. Search `growl`. The lab now has **551 synth entries**: 158 SLOOP, 138 media-independent LOOM and 255 PEAK, including INIT entries. No kits or LOOM sample bank. Earlier 565-entry results included 14 SLOOP Jacquard adaptations. We removed those from **the lab catalog only**; original LOOM Jacquard is still here and the production port is unchanged.

**Pitch finding:** LOOM's [recipe helper](../vendor/fm1-loom/tools/presets/lib.py#L106-L120) defaults bass patches to −2 octaves for the hardware keyboard. `growl` and `wobble` inherit it; the SLOOP port didn't. With MIDI 60 the Growl renders measured about 65.5 Hz vs 261.6 Hz. This wasn't random tuning or a lab input bug. Keep reference transposition visible in comparisons. Andy doesn't want a production preset silently transposing authored pitches; a suggested audition register is a separate idea.

## Listening checks

- LOOM Jacquard `vowel pad`: copy to B, hold a chord and change **Track LFO → amount** from +26 to 0 in B. Compare with **1** / **2**, restore the amount, then turn up rate. The LFO moves Scan. Try targeting a mod envelope at pitch with a small amount and loop on. See the [lab guide](../apps/sound-lab/README.md) for mode behavior and limits.

- SLOOP ANALOG `WOBBLE`: lower **LFO depths → Filter → cutoff** from 40 to 0 in B. Restore it, change the wave and try an insert. Changing voice mode or effective unison size cuts held notes. See the [SLOOP listening guide](research/sound-lab-controls.md#sloop-listening-guide) for other modulation examples.
- Start low. Load LOOM Knit `dusty pad` into A, choose **Edit A** → **Copy to B**, hold a chord and reduce Width in B. Compare **1** / **2**, then change Voices (copies per note). Try bypassing Juno on `juno pad`. The [sound inventory](research/sound-inventory.md#first-sound-lab-session) has more listening cases.
- PEAK: try **Jump to… → Voice matrix** on `INSECTARIUM`. Zero slot 1 then slot 2. In **Performance**, Animate 1 moves the filter and Animate 2 adds space on every factory patch. The shared tempo now reaches all three engines. To isolate processing, bypass chorus, delay and reverb while retaining bus distortion. Then try bypassing bus distortion and voice drive separately. Bypassed spatial processors pause; tails may resume. LOOM insert and return bypasses use zero mix; Tape also affects pitch. SLOOP bypasses zero individual sends, preserving the return tails.
- Save a named variation, reset individual controls and all edits, then reload it after a refresh. Variations use separate browser storage; edits don't change annotations or the other slot. Matching still uses factory trims. Revisit variation calibration after listening.
- The editor covers selected native controls, not every parameter or modulation. LOOM's LFO type selects a page of five dependent fields. Send the type before the whole new page; don't replay dependent overrides against a different type. Check whether enough of each sound is exposed. Do not replace the DSP for knob edits: send deltas, including factory values for removed overrides. A live reset doesn't rewind a voice or erase tails.

## Code map

Paths below are under [`apps/sound-lab/`](../apps/sound-lab/). The app uses Vite, Solid 2 and TypeScript.

| Start here                                                                                                                                                           | Responsibility                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [App.tsx](../apps/sound-lab/src/App.tsx), [Browser.tsx](../apps/sound-lab/src/Browser.tsx), [session.ts](../apps/sound-lab/src/session.ts)                           | UI, filtering, slot selection, shared held pitches and input ownership, gain, startup and teardown. [midi.ts](../apps/sound-lab/src/midi.ts) handles opt-in input, sustain and hotplug.                                                                                                                                                                                            |
| [library.ts](../apps/sound-lab/src/library.ts)                                                                                                                       | Browser-local `sound-lab:library:v1`. Entries use `source:nativeId`, not display order or name. Preserve saved data, including unknown or hidden entries. Back up before changing storage or reassigning IDs.                                                                                                                                                                      |
| [audio.ts](../apps/sound-lab/src/audio.ts), [reference.mjs](../apps/sound-lab/assets/reference.mjs)                                                                  | One 44.1 kHz context, two independent worklet nodes and post-render monitor gains. Compiled WASM modules go in `processorOptions` at construction. Sending modules through the live message port failed in Chromium. Send IDs and ordinary data instead. Both slots receive notes; don't promise sample-aligned attacks.                                                           |
| [loom.c](../apps/sound-lab/native/loom.c), [peak.c](../apps/sound-lab/native/peak.c)                                                                                 | Lab-only reference hosts. Control metadata is read from initialized patches. Edits apply in place. The [PEAK patch](../apps/sound-lab/native/peak-patch.py) modifies temporary build copies only. LOOM renders **256 frames** and delivers two 128-frame halves; rendering at 128 changes return timing. PEAK runs its full eight-voice configuration serially with arp latch off. |
| [Editor.tsx](../apps/sound-lab/src/Editor.tsx), [patch.ts](../apps/sound-lab/src/patch.ts), [controls.mjs](../apps/sound-lab/scripts/controls.mjs)                   | Slot editing, versioned variations and control generation. Regenerate `assets/controls.json` via `pnpm --filter sound-lab controls` after a host, bank or control change. Bump the revision before incompatible changes.                                                                                                                                                           |
| [catalog.mjs](../apps/sound-lab/scripts/catalog.mjs), [calibrate.mjs](../apps/sound-lab/scripts/calibrate.mjs), [offline.mjs](../apps/sound-lab/scripts/offline.mjs) | Generate `assets/catalog.json` from native loaders and the packaged factory bank, then `assets/trims.json` from actual worklet renders. Edit generators, not generated tables. Normal builds consume checked-in assets.                                                                                                                                                            |

PEAK variation IDs 0–61 keep their original meanings. Further patch controls use 64 + the pinned parameter index, performance inputs and master tuning start at 320. The [generator](../apps/sound-lab/scripts/peak-controls.mjs) uses the native parameter keys and expanded patch. The shared controls table stores a base per layout plus position/value pairs; this is separate from user variations, which still store control IDs. To rebuild PEAK alone use `bash apps/sound-lab/native/build-peak.sh`.

The lab uses SLOOP's packaged `Renderer` with a [lab-only WASM adapter](../apps/sound-lab/native/sloop.c) and gain **after** the limiter. Rebuild just that asset with `python3 apps/sound-lab/native/build-sloop.py` from the root. The [SLOOP editor](../apps/sound-lab/assets/sloop-edit.mjs) retains IDs 0–21, uses the existing voice command and writes additional native controls outside the sequencer parameter storage (which ends at TRIM). No production API change. For reference changes follow [rebuild and native comparison instructions](../apps/sound-lab/README.md#verify-and-rebuild). Pinned inputs: SLOOP `74f5a83`, [LOOM `052be23`](research/loom.md) with base `3d3fb89`, [PEAK `044211b`](research/peak.md) with base `6701f09`. The base headers aren't interchangeable. Keep source, notices and asset provenance together; the lab build alone isn't a source distribution.

## Production boundary

The SLOOP 3 migration is complete. `@plaything/instrument` exports detached `Score` and live `Plaything`. The [sequencer](../apps/sequencer/README.md) and [sound check](../apps/sound-check/README.md) exercise that API; all three apps are experiments, not specifications. See the [TypeScript reference](typescript-api.md), [instrument semantics](instrument-api.md) and [firmware workflow](../README.md#firmware) rather than inferring behaviour from a UI.

- **Standardise how you interact with a synthesizer, not how the synthesizer works.** Keep the imperative TypeScript API central. Applications own audition policy; firmware owns timing, DSP and playback mechanics.
- [ADR 010](decisions/010-extensible-synthesis-engines.md) specifies one integrated production playback system. Independent reference modules are for auditioning. No engine shortlist, stereo voice contract or new production effects architecture has been agreed. Preserve factory sounds until evidence supports a deliberate change.
- The preferred direction is one reusable effects library, shared instances by default and local processing where it matters. Distinguish intrinsic sound processing, user-added track inserts and composition-wide returns. Existing [track send overrides](instrument-api.md#track-send-overrides) survive preset changes. The rest is design direction, not an implemented feature.

## Verification before handing back

```sh
fnm exec --using=24 pnpm --filter sound-lab test
fnm exec --using=24 pnpm check
fnm exec --using=24 pnpm lint
fnm exec --using=24 pnpm build
# Run Prettier --check on the files you changed.
git diff --check
```

Keep verification proportional. Run the relevant existing checks; avoid building extensive automated audition or browser test infrastructure. For a control change, give Andy a short manual comparison: name a preset, change one setting in B while holding a key, switch with **1** / **2**, and reset. For DSP changes, check native and WASM agreement where relevant. For instrument or sequencer changes see the [workspace verification commands](../README.md#verification).

Watch for Solid 2 startup writes: initialize signals from storage instead of calling setters during component creation. Past browser checks were muted and MIDI was simulated; don't infer listening quality or physical MIDI validation from them.
