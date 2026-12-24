# Plaything handoff: SLOOP 3 after Step 3

**Resume here:** the SLOOP 3 firmware, TypeScript instrument and next-bar score replacement work. Both shipped apps and the root package export still use SLOOP 2. **Step 4 (app migration) has not started.** Confirm scope with Andy before implementing it. The recommended first slice is the sound-check app, not the sequencer.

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

At handoff, Plaything HEAD `a9c6015` includes Step 2 verification and correctly pins firmware `e227816` (`main`). **Step 3 is in both working trees, not those commits.** Check the current state rather than assuming it's still uncommitted. In particular, `vendor/sloop3-fm1/browser/test_swap.mjs` and `packages/sloop/src/__tests__/sloop3-queue.test.ts` were new, untracked tests. A parent diff alone won't show the firmware edits. Don't reset, clean or update the submodule over local work.

Andy handles commits and pushes in GitHub Desktop. Commit and publish the firmware fork first, then include its new `vendor/sloop3-fm1` gitlink, matching generated assets, tests and docs in Plaything. Don't commit or push on Andy's behalf unless asked.

Read [AGENTS.md](../AGENTS.md), [architecture and ADR index](architecture.md), [instrument API](instrument-api.md) and [research index](research/README.md). For migration, start with [ADR 009](decisions/009-sloop-3-migration.md) (**Proposed**, not a settled compatibility plan) and [ADR 006](decisions/006-pattern-buffering.md) (accepted replacement semantics). Research describes evidence, not requirements.

## What's working

- **Step 1 — firmware.** Eight freely assignable synth/kit slots, shared 32-voice pool, 14 synth engines including Loom's Jacquard, 172 synth sounds and 37 kits. Jacquard supports modulation on five targets. Track sends feed shared chorus, delay and reverb. The browser extensions live in the canonical fork under `vendor/sloop3-fm1`, not the hardware configuration.
- **Step 2 — instrument.** Import `Score` and `Sloop` from `@plaything/sloop/sloop3`. `Score` is detached, editable data. Create `Sloop` from a user gesture with `await Sloop.create({ monitorCpu: true })`; it owns the audio connection, live editing, audition, transport and meters. Dispose it on teardown. `@plaything/sloop` without the suffix is still SLOOP 2.
- **Step 3 — replacement.** `sloop.apply(score)` is immediate. `sloop.apply(score, { quantize: "bar" })` copies the entire score and waits for the next global 4/4 bar while playing. Neither starts playback. While stopped, both are immediate. Observe `change` and `sloop.queued`; the live model reflects the swap on audio-thread acknowledgement. Latest successful queue wins. Immediate apply cancels; Stop and Panic promote the pending score without restarting. Master and fill remain live-only.

Track numbers are **1–8**; steps are **0–127**. `track.instrument()` inspects. Passing `"synth"` or `"drums"` **assigns** that kind: idempotent for the same kind, destructive otherwise. Confirm conversions in the UI and reacquire stale handles. Notes and hits are additive by pitch, not chord replacement. Durations and nudges use fractional local steps. Parameter values are numbers or complete LFO/envelope descriptions. Presets write their sends; later send edits win. See the [package README](../packages/sloop/README.md#live-sloop-3-playback) for examples.

## Recommended next work: Step 4

1. **Migrate `apps/sloop-poc` first.** Start in `src/main.ts`. Use the temporary SLOOP 3 entry point and its catalog, typed handles, live audition, controls and meters. Keep the other app and root export working. Verify gesture startup, sound changes, held-key release, kit audition and teardown. Let Andy audition the result before expanding scope.
2. **Plan sequencer compatibility before porting `apps/sloop-sequencer`.** Inspect `src/session.ts`, `App.tsx`, `demo.ts`, `selection.ts` and `components/`. Resolve locks, swing, ratchets, slide, accent and alternate-kit audition explicitly; the SLOOP 3 public API does not provide equivalents for all of them. Use durations rather than ties. Sequenced arp and strum are deferred. Don't silently drop features or assume SLOOP 2's fixed drum slot, 64 steps or chord semantics.
3. **Keep the scratchpad contract.** Evaluate trusted local JavaScript explicitly against a fresh `Score` bound to `sloop`. A failed evaluation must leave active and pending scores alone. Default to next-bar application while running; when stopped, apply then call `play()` separately. GUI edits stay immediate until the next complete replacement. Preserve `plaything.scratchpad` as text, never auto-run it, and explain unsupported old calls rather than silently rewriting them.
4. **Retire SLOOP 2 only after both apps are verified and Andy agrees.** Then consolidate the package entry point and revisit ADR 009. The temporary parallel exports are not a permanent multi-engine architecture.

Keep UI in the apps (SolidJS and colocated CSS Modules for the sequencer). The framework-independent TypeScript API controls the instrument; it isn't an authoring DSL. More guest engines, effects, Fluid, MIDI and continuous generation can wait. Ask one material design question at a time.

## If a playback regression appears

- `packages/sloop/src/sloop3/`: `track.ts`, `instrument.ts`, `pattern.ts` and `score.ts` own editing and snapshots. `commands.ts` translates to zero-based native slots and packed events. `live.ts` owns batching, awaited snapshots and active versions; `audio.ts` owns the Web Audio lifecycle. Playback generations reject stale playheads; score versions protect edits across delayed swap acknowledgements. They solve different races.
- `vendor/sloop3-fm1/browser/worklet.mjs` owns the only DSP instance. It stages all eight patterns and recalculates the pending changes after live edits. `browser/adapter.c` and `seq/seq.c` split **sequencer advancement**, not PCM rendering, at the bar. The old tempo supplies the crossing block's increment; the new tempo applies to the next block. Audio remains 64-frame blocks at 44.1 kHz. Don't poll after rendering, use a JS timer or use native `seq_queue()` (it resets track origins).
- A queued swap preserves elapsed phase and held-note deadlines on unchanged sounds, even across division changes. A seven-step sixteenth loop reaches zero-based step 2 at the first bar, not 0. Changing preset or kind cuts that slot's voices. The ordinary immediate pattern loader can release sequenced notes; don't substitute it for staged commit. Unchanged scores must not reload presets or reset motion.
- Start with `packages/sloop/src/__tests__/sloop3-queue.test.ts`, `sloop3-playback.test.ts` and `support/player.ts` for real packaged stereo comparisons and delayed replies. Fork tests live in `browser/test_swap.mjs`, `test_worklet.mjs` and `test_native.py`. Compare actual PCM, not only getters, commands or displayed playheads.

## Build and verification

Use Node 24 through `fnm`. Checked-in assets let app work proceed without Emscripten. For firmware changes, edit the fork, not `packages/sloop/assets/sloop3/`; regenerate through the parent scripts. The unsuffixed `firmware:build` and `firmware:sync` commands target **SLOOP 2**.

```sh
# Firmware changes only; build requires Emscripten. Test checks asset freshness.
fnm exec --using=24 pnpm firmware:sloop3:build
fnm exec --using=24 pnpm firmware:sloop3:sync
fnm exec --using=24 pnpm firmware:sloop3:test
fnm exec --using=24 pnpm exec prettier --check --ignore-path /dev/null vendor/sloop3-fm1/browser/{worklet.mjs,test_worklet.mjs,test_swap.mjs,README.md}

# Package and workspace
fnm exec --using=24 pnpm --filter @plaything/sloop test
fnm exec --using=24 pnpm format
fnm exec --using=24 pnpm check
fnm exec --using=24 pnpm lint
fnm exec --using=24 pnpm build
git diff --check
git -C vendor/sloop3-fm1 diff --check
```

Step 3 baseline: **69 package tests, 802 native/WASM comparisons with zero PCM difference, 30 combined swap/worklet tests**, native Jacquard tests and workspace checks passed. Timing coverage includes every integer tempo from 40–240 BPM and all 100 division transitions. A short Chromium 147 production-bundle check exercised four successive swaps on eight tracks, reaching 32 voices with no reported render overruns. That's a smoke test, not a device performance guarantee or sample-accuracy claim.

**Don't start dev or preview servers without asking.** Andy prefers to do manual testing. Prior automated browser checks used intercepted production assets without a server. Don't depend on neighbouring projects: `../sloop3-fm1` is read-only and `../sloop3-poc` is a paused standalone experiment with an obsolete API. Preserve its `compare.local/` listening comparisons and backups. Keep source attribution, licenses and sample notices with firmware assets.
