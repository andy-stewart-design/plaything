# Plaything handoff

**Sound Lab Phase 4 is ready for listening.** Try [repeatable phrases](../apps/sound-lab/README.md#repeat-a-phrase) with the [patch editor](../apps/sound-lab/README.md#edit-and-compare). Phase 5, comparing effects independently, is still separate. The immediate goal is to learn which sounds, controls and effects are worth bringing into Plaything, **not** to port another synth or settle the production architecture.

## Before touching the checkout

The branch is `sound-lab`. `b080444` includes Phase 3. Phase 4 phrase playback, tests and docs were in the working tree at handoff. Recheck rather than assuming this snapshot is current.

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

## The five-stage plan

| Phase                             | Status      | Scope                                                                                                                    |
| --------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------ |
| 1 · Real-time feasibility         | Done        | Play SLOOP 3, LOOM-8 and PEAK interactively using their own DSP. [Measurements and limits](research/sound-lab.md).       |
| 2 · Browse and curate             | Done        | Unified search and filters, two live A/B slots, computer keyboard, touch, MIDI input, favourites, collections and notes. |
| 3 · Take a sound apart            | Implemented | Inspect and edit native parameters, selectively bypass effects, reset edits and save/reload variations.                  |
| 4 · Repeatable auditions          | Implemented | Fixed preset loudness matching, programmable phrases, fresh replay and continuous looping on both slots.                 |
| 5 · Compare effects independently | Not started | Feed the same captured input through different algorithms. Then hold the algorithms fixed and vary routing.              |

## Reorient by playing it

See the [Sound Lab guide](../apps/sound-lab/README.md). On Andy's machine, `pnpm --filter sound-lab dev` is the manual start command. No compiler or firmware checkout is needed for ordinary app builds.

1. Start audio at low **Level**. The initial pair is LOOM Knit `dirty reese` and PEAK `REESE`. Drop two octaves, hold a key, and switch with **1** / **2**. Switching changes only what you hear. Loading a result replaces the monitored slot and replays held notes there; the other slot keeps sounding. **Esc** cuts both.
2. Compare **Matched** with **Raw**. Raw keeps the current processing; it is **not dry**. Dirty Reese measured about 14.5 dB below PEAK Reese before matching. Fixed trims are +3.84 and −10.67 dB respectively. **Fine trim** adds a saved correction by ear. Level is independent. Don't flatten velocity or dynamics with automatic gain riding. See [calibration method and limits](../apps/sound-lab/CALIBRATION.md).
3. Search `growl`. The lab now has **551 synth entries**: 158 SLOOP, 138 media-independent LOOM and 255 PEAK, including INIT entries. No kits or LOOM sample bank. Earlier 565-entry results included 14 SLOOP Jacquard adaptations. We removed those from **the lab catalog only**; original LOOM Jacquard is still here and the production port is unchanged.

**Pitch finding:** LOOM's [recipe helper](../vendor/fm1-loom/tools/presets/lib.py#L106-L120) defaults bass patches to −2 octaves for the hardware keyboard. `growl` and `wobble` inherit it; the SLOOP port didn't. With MIDI 60 the Growl renders measured about 65.5 Hz vs 261.6 Hz. This wasn't random tuning or a lab input bug. Keep reference transposition visible in comparisons. Andy doesn't want a production preset silently transposing authored pitches; a suggested audition register is a separate idea.

## Phase 4 listening checks

- Start low. Try **Velocity steps** on two electric pianos and **Staggered chord** on two pads. Play and Replay initialize fresh patches; Loop repeats the input and keeps tails. Manual input pauses while a phrase is running; switching the monitor and live patch edits remain available.
- **Program** uses zero-based beat, length in beats, velocity, then MIDI pitches. Save a phrase, reload the page and use it on another pair. The local phrase store is independent of patch variations and annotations.
- [Phrase compiler](../apps/sound-lab/src/phrase.ts) → [audio host](../apps/sound-lab/src/audio.ts) → [worklet](../apps/sound-lab/assets/reference.mjs). The shared 256-frame grid keeps LOOM on native block boundaries; the future audio frame aligns dispatch, not acoustic onset. Never schedule gates from UI progress messages.

## Phase 3 listening checks

- Start low. Load LOOM Knit `dusty pad` into A, choose **Edit A** → **Copy to B**, hold a chord and reduce Width in B. Compare **1** / **2**, then change Voices (copies per note). Try bypassing Juno on `juno pad`. The [sound inventory](research/sound-inventory.md#first-sound-lab-session) has more listening cases.
- PEAK: bypass chorus, delay and reverb while retaining bus distortion. Then try bypassing bus distortion and voice drive separately. Bypassed spatial processors pause; tails may resume. LOOM insert and return bypasses use zero mix; Tape also affects pitch. SLOOP bypasses zero individual sends, preserving the return tails.
- Save a named variation, reset individual controls and all edits, then reload it after a refresh. Variations use separate browser storage; edits don't change annotations or the other slot. Matching still uses factory trims. Revisit variation calibration after listening.
- The editor covers selected native controls, not every parameter or modulation. Check whether enough of each sound is exposed. Do not replace the DSP for knob edits: send deltas, including factory values for removed overrides. A live reset doesn't rewind a voice or erase tails.

## Code map

Paths below are under [`apps/sound-lab/`](../apps/sound-lab/). The app uses Vite, Solid 2 and TypeScript.

| Start here                                                                                                                                                           | Responsibility                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [App.tsx](../apps/sound-lab/src/App.tsx), [Browser.tsx](../apps/sound-lab/src/Browser.tsx), [session.ts](../apps/sound-lab/src/session.ts)                           | UI, filtering, slot selection, shared held pitches and input ownership, gain, startup and teardown. [midi.ts](../apps/sound-lab/src/midi.ts) handles opt-in input, sustain and hotplug.                                                                                                                                                                                            |
| [library.ts](../apps/sound-lab/src/library.ts)                                                                                                                       | Browser-local `sound-lab:library:v1`. Entries use `source:nativeId`, not display order or name. Preserve saved data, including unknown or hidden entries. Back up before changing storage or reassigning IDs.                                                                                                                                                                      |
| [audio.ts](../apps/sound-lab/src/audio.ts), [reference.mjs](../apps/sound-lab/assets/reference.mjs)                                                                  | One 44.1 kHz context, two independent worklet nodes and post-render monitor gains. Compiled WASM modules go in `processorOptions` at construction. Sending modules through the live message port failed in Chromium. Send IDs and ordinary data instead. Live note messages are not sample-aligned. Phrases schedule both slots on the same audio clock.                           |
| [loom.c](../apps/sound-lab/native/loom.c), [peak.c](../apps/sound-lab/native/peak.c)                                                                                 | Lab-only reference hosts. Control metadata is read from initialized patches. Edits apply in place. The [PEAK patch](../apps/sound-lab/native/peak-patch.py) modifies temporary build copies only. LOOM renders **256 frames** and delivers two 128-frame halves; rendering at 128 changes return timing. PEAK runs its full eight-voice configuration serially with arp latch off. |
| [Editor.tsx](../apps/sound-lab/src/Editor.tsx), [patch.ts](../apps/sound-lab/src/patch.ts), [controls.mjs](../apps/sound-lab/scripts/controls.mjs)                   | Slot editing, versioned variations and control generation. Regenerate `assets/controls.json` via `pnpm --filter sound-lab controls` after a host, bank or control change. Bump the revision before incompatible changes.                                                                                                                                                           |
| [catalog.mjs](../apps/sound-lab/scripts/catalog.mjs), [calibrate.mjs](../apps/sound-lab/scripts/calibrate.mjs), [offline.mjs](../apps/sound-lab/scripts/offline.mjs) | Generate `assets/catalog.json` from native loaders and the packaged factory bank, then `assets/trims.json` from actual worklet renders. Edit generators, not generated tables. Normal builds consume checked-in assets.                                                                                                                                                            |

The lab hosts SLOOP's packaged `Renderer` directly to control gain **after** its limiter. That's an internal lab dependency, not a new public API. For reference changes follow [rebuild and native comparison instructions](../apps/sound-lab/README.md#verify-and-rebuild). Pinned inputs: SLOOP `74f5a83`, [LOOM `052be23`](research/loom.md) with base `3d3fb89`, [PEAK `044211b`](research/peak.md) with base `6701f09`. The base headers aren't interchangeable. Keep source, notices and asset provenance together; the lab build alone isn't a source distribution.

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

For instrument or sequencer changes also run the [workspace test commands](../README.md#verification). For DSP changes compare native and WASM output. At handoff 56 lab tests passed. [Phrase tests](../apps/sound-lab/test/phrase.test.mjs) compare fresh replay with direct gates on one edited patch per engine and exercise loop and replacement boundaries. The [patch tests](../apps/sound-lab/test/patch.test.mjs) compare factory metadata and pre-note edit/reset against a fresh render across all 551 entries (48 quanta, MIDI 60 velocity 100). Held edits are sampled separately, not exhaustively. The 24 native reference comparisons cover six selected sounds per reference, single notes and chords, **not the whole bank**. The calibration sweep covers the bank but isn't a fidelity or listening test.

Check **development as well as production**. Solid 2 caught a startup write that the production bundle allowed: initialize signals from storage rather than calling setters during component creation. Test empty, saved and malformed libraries. Hold a chord across A/B switches, replace just one slot, release it, panic, stop and retry a failed load. Existing browser checks were muted; MIDI was simulated. A coarse dual-slot run saw one 5 ms interval against a 2.9 ms quantum. Don't claim glitch-free performance or physical MIDI validation without further tests.
