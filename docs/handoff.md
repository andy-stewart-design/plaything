# Plaything handoff: SLOOP 3 after Step 4b

**Resume here:** the SLOOP 3 instrument supports next-bar replacement and native sequencing gestures. Andy has auditioned the migrated sound check (`apps/sloop-poc`). The sequencer and scratchpad now use the same temporary SLOOP 3 API as the sound check. The package root still uses SLOOP 2. Confirm verification and retirement scope with Andy. Both apps are experiments, not product specifications: the eventual experience is code-first, and audition policy belongs to the caller.

## First five minutes

Work in `/Users/andy/Documents/Development/plaything`, branch `sloop3`. The shell may start in the neighbouring `web-audio` project. Check both Git histories before touching anything:

```sh
cd /Users/andy/Documents/Development/plaything
git status -sb -uall
git log -3 --oneline
git ls-tree HEAD vendor/sloop3-fm1
git -C vendor/sloop3-fm1 status -sb -uall
git -C vendor/sloop3-fm1 log -2 --oneline
```

Step 3.5 is committed as Plaything `5558e4a` and firmware `e6e6931`. Check both working trees and the recorded gitlink before touching local work. A parent diff alone won't show firmware edits. Don't reset, clean or update the submodule over local work.

Andy handles commits and pushes in GitHub Desktop. Commit and publish the firmware fork first, then include its new `vendor/sloop3-fm1` gitlink, matching generated assets, tests and docs in Plaything. Don't commit or push on Andy's behalf unless asked.

Read [AGENTS.md](../AGENTS.md), [architecture and ADR index](architecture.md), [instrument API](instrument-api.md) and [research index](research/README.md). For migration, start with [ADR 009](decisions/009-sloop-3-migration.md) (**Proposed**, not a settled compatibility plan) and [ADR 006](decisions/006-pattern-buffering.md) (accepted replacement semantics). Research describes evidence, not requirements.

## What's working

- **Step 1 — firmware.** Eight freely assignable synth/kit slots, shared 32-voice pool, 14 synth engines including Loom's Jacquard, 172 synth sounds and 37 kits. Jacquard supports modulation on five targets. Track sends feed shared chorus, delay and reverb. The browser extensions live in the canonical fork under `vendor/sloop3-fm1`, not the hardware configuration.
- **Step 2 — instrument.** Import `Score` and `Sloop` from `@plaything/sloop/sloop3`. `Score` is detached, editable data. Create `Sloop` from a user gesture with `await Sloop.create({ monitorCpu: true })`; it owns the audio connection, live editing, audition, transport and meters. Dispose it on teardown. `@plaything/sloop` without the suffix is still SLOOP 2.
- **Step 3 — replacement.** `sloop.apply(score)` is immediate. `sloop.apply(score, { quantize: "bar" })` copies the entire score and waits for the next global 4/4 bar while playing. Neither starts playback. While stopped, both are immediate. Observe `change` and `sloop.queued`; the live model reflects the swap on audio-thread acknowledgement. Latest successful queue wins. Immediate apply cancels; Stop and Panic promote the pending score without restarting. Master and fill remain live-only.
- **Step 3.5 — sequencing gestures.** Both `Score` and `Sloop` have global and per-track swing, note and hit ratchets and accents, synth slides and 32 numeric step locks per track. See [ADR 013](decisions/013-preserve-sounding-gestures.md) and [the API](instrument-api.md). Locks follow the current nominal step, even on rests; motion continues underneath. Pending repetitions keep their launch grid. Slides require an actual sounding sequenced source, not a preceding event in the incoming pattern.

Track numbers are **1–8**; steps are **0–127**. `track.instrument()` inspects. Passing `"synth"` or `"drums"` **assigns** that kind: idempotent for the same kind, destructive otherwise. Confirm conversions in the UI and reacquire stale handles. Notes and hits are additive by pitch, not chord replacement. Durations and nudges use fractional local steps. Parameter values are numbers or complete LFO/envelope descriptions. Preset and kit send defaults apply only where the track has no explicit override. See the [package README](../packages/sloop/README.md#live-sloop-3-playback) for examples.

## Step 4b — sequencer port

- The [sequencer](../apps/sloop-sequencer/README.md) edits eight assignable synth/kit slots and individual events. The Step editor shows duration instead of ties, nudge, conditions, ratchets, accent, synth slide and locks (including on rests). Pad audition does not write events. Changing kind or clearing a track asks for confirmation, including for hidden data.
- **Run** evaluates trusted, synchronous scratchpad text against a fresh detached `Score`. It defaults to next-bar while playing and applies then starts playback while stopped. A failed evaluation leaves active and pending scores alone. `plaything.scratchpad` stores text only; legacy calls get migration guidance, not automatic execution or rewriting. Sequenced arp and strum are deferred.
- Before retiring SLOOP 2, verify both apps with Andy. In the sequencer, check explicit Run, queue supersession and failed Run, reload with legacy text, preset and kit changes, per-event edits, rest locks and sounding gestures across a swap. Then revisit [ADR 009](decisions/009-sloop-3-migration.md), which remains **Proposed** until Andy agrees to retire the SLOOP 2 root.

Keep UI in the apps (SolidJS and colocated CSS Modules for the sequencer). The framework-independent TypeScript API controls the instrument; it isn't an authoring DSL. More guest engines, effects, Fluid, MIDI and continuous generation can wait. Ask one material design question at a time.

## If a playback regression appears

- `packages/sloop/src/sloop3/`: `track.ts`, `instrument.ts`, `pattern.ts` and `score.ts` own editing and snapshots. `commands.ts` translates to zero-based native slots and packed events. `live.ts` owns batching, awaited snapshots and active versions; `audio.ts` owns the Web Audio lifecycle. Playback generations reject stale playheads; score versions protect edits across delayed swap acknowledgements. They solve different races.
- `vendor/sloop3-fm1/browser/worklet.mjs` owns the only DSP instance. It stages all eight patterns and recalculates the pending changes after live edits. `browser/adapter.c` and `seq/seq.c` split **sequencer advancement**, not PCM rendering, at the bar. The old tempo supplies the crossing block's increment; the new tempo applies to the next block. Audio remains 64-frame blocks at 44.1 kHz. Don't poll after rendering, use a JS timer or use native `seq_queue()` (it resets track origins).
- A queued swap preserves elapsed phase and held-note deadlines on unchanged sounds, even across division changes. A seven-step sixteenth loop reaches zero-based step 2 at the first bar, not 0. Changing preset or kind cuts that slot's voices. Live and staged pattern installation now share gesture preservation. Staging still matters for ordering the complete swap at the crossing. Unchanged scores must not reload presets or reset motion.
- Start with `packages/sloop/src/__tests__/sloop3-gestures.test.ts`, `sloop3-queue.test.ts`, `sloop3-playback.test.ts` and `support/player.ts` for real packaged stereo comparisons and delayed replies. Fork tests live in `browser/test_swap.mjs`, `test_worklet.mjs` and `test_native.py`. Compare actual PCM, not only getters, commands or displayed playheads.

## Build and verification

Use Node 24 through `fnm`. Checked-in assets let app work proceed without Emscripten. For firmware changes, edit the fork, not `packages/sloop/assets/sloop3/`; regenerate through the parent scripts. The unsuffixed `firmware:build` and `firmware:sync` commands target **SLOOP 2**.

```sh
# Firmware changes only; build requires Emscripten. Test checks asset freshness.
fnm exec --using=24 pnpm firmware:sloop3:build
fnm exec --using=24 pnpm firmware:sloop3:sync
fnm exec --using=24 pnpm firmware:sloop3:test
fnm exec --using=24 pnpm exec prettier --check --ignore-path /dev/null vendor/sloop3-fm1/browser/{worklet.mjs,test_worklet.mjs,test_swap.mjs,README.md}

# Sequencer (no server)
fnm exec --using=24 pnpm --filter sloop-sequencer exec node --test test/scratchpad.test.ts
fnm exec --using=24 pnpm --filter sloop-sequencer check
fnm exec --using=24 pnpm --filter sloop-sequencer lint
fnm exec --using=24 pnpm --filter sloop-sequencer build

# Package and workspace
fnm exec --using=24 pnpm --filter @plaything/sloop test
# Use scoped Prettier for files changed in your slice.
fnm exec --using=24 pnpm check
fnm exec --using=24 pnpm lint
fnm exec --using=24 pnpm build
git diff --check
git -C vendor/sloop3-fm1 diff --check
```

Step 4b verification on Plaything `5558e4a` plus the sequencer migration, with firmware `e6e6931`: three detached scratchpad tests and 102 package tests passed under Node 24. Separate muted Chromium 153 smoke checks exercised the production bundle with intercepted assets and the built worklet loaded via a blob URL. They covered saved and blocked storage, explicit Run, failed Run with a queue, a kind change on the downbeat, Immediate, Stop, Panic during startup, Fill, Reset, recovery from load and worklet errors, per-pitch editing, rest locks, step 128 and independent kits. No manual listening or cross-browser verification yet.

Step 3.5 verification: **102 package tests, 804 native/WASM comparisons with zero PCM difference, 36 combined swap/worklet tests**, native gesture and Jacquard tests and workspace checks passed. Timing coverage includes every integer tempo from 40–240 BPM and all 100 division transitions. These compare the browser fork's native and WASM builds, not the hardware.

At Step 3, a short Chromium 147 production-bundle check exercised four successive swaps on eight tracks, reaching 32 voices with no reported render overruns. That's a smoke test, not a device performance guarantee or sample-accuracy claim.

**Don't start dev or preview servers without asking.** Andy prefers to do manual testing. Prior automated browser checks used intercepted production assets without a server. Don't depend on neighbouring projects: `../sloop3-fm1` is read-only and `../sloop3-poc` is a paused standalone experiment with an obsolete API. Preserve its `compare.local/` listening comparisons and backups. Keep source attribution, licenses and sample notices with firmware assets.
