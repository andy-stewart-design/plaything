# What would it take to run these instruments together?

[Research index](README.md) · [Implementation plan](../runtime-plan.md)

**Source inspection at Plaything `409b74b`**, including the checked-out submodule pins below. The initial investigation involved no build, prototype, timing measurement or listening test. The [subsequent dry comparison](#step-1-dry-analog-comparison) is reported separately. The difficulty assessments are estimates, not measurements. This is about multiple instruments in **one `WebAssembly.Instance`**, not just one page, audio clock or compiled binary.

**Finding:** the best first boundary is a playable instrument with its own mutable state and a stereo output. The three reference hosts rely on WASM isolation. Linking them together wouldn't make any one of them independently instantiable. Conversely, pulling out an oscillator doesn't preserve the sound of its preset.

## Where isolation comes from today

[Sound Lab startup](../../apps/sound-lab/src/audio.ts) compiles three modules. Each of two worklet nodes [instantiates its selected renderer](../../apps/sound-lab/assets/reference.mjs#L36-L65). Loading a different sound gives that slot fresh globals, buffers and memory; an ordinary edit does not. Both render even when one monitor gain is down. Same-engine A/B therefore demonstrates **two instances of one module**, not two instrument contexts sharing one instance.

| Pinned source                    | Native timing at 44.1 kHz                                                                                                                                                                                               | What a sound shares today                                                                                           |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| SLOOP 3 `74f5a83`                | [64 frames](../../vendor/sloop3-fm1/core/gb.h#L18-L22); the [browser renderer](../../vendor/sloop3-fm1/browser/README.md) adapts blocks to output                                                                       | Eight tracks, 32 voices plus eight steal tails, track FX pools, returns, master and sequencer                       |
| LOOM-8 `052be23`, base `3d3fb89` | [64-frame control chunks](../../vendor/fm1-loom/app/dsp/synth.h#L18-L30), [16-frame filter updates](../../vendor/fm1-loom/app/dsp/synth.c#L39-L45); [256-frame lab render](../../apps/sound-lab/native/loom.c#L99-L113) | Project, 16 synth voices with additional per-track and algorithm limits, inserts, returns and engine-specific pools |
| PEAK `044211b`, base `6701f09`   | [16-frame control ticks](../../vendor/peak-fm1/app/dsp/peak.h#L10-L15); [128-frame lab render](../../apps/sound-lab/native/peak.c#L10-L63)                                                                              | Eight voices, controller and clock state, wavetable slots, stereo FX and routing, even with two parts               |

A shared frame counter needn't imply a common internal block size. LOOM serves two browser quanta from one native render. An edit between halves cannot affect samples already computed. Some returns depend on the previous block's sends, so simply halving the block changes the sound. This constraint applies to the **full chain**; it is not evidence that every extracted oscillator needs 256 frames.

**Earlier measurements**, not results for the proposed runtime: [24/24 note and chord captures](sound-lab.md#block-size-affects-the-sound) matched the native LOOM and PEAK float taps before monitor gain (six patches each, fresh starts). A [muted Chromium two-slot check](sound-lab.md#phase-2--two-slot-comparison) saw a 5 ms interval in 8,192 coarse callback measurements. Neither proves a worst-case budget for one integrated callback. At 44.1 kHz, 128 frames give the **whole** graph about 2.90 ms, not 2.90 ms per instrument.

## Extraction boundaries

### SLOOP: start below the browser host

The [adapter](../../vendor/sloop3-fm1/browser/adapter.c#L17-L37) has one sound, sequencer, staging area and set of buffers. `init()` is guarded, not a constructor. Much is in `gb_sound`, but [bus and initialization state](../../vendor/sloop3-fm1/engine/sound.c#L10-L15), [insert pools](../../vendor/sloop3-fm1/engine/trackfx.c#L58-L65), [FM6](../../vendor/sloop3-fm1/engine/fm6.c#L109-L111), [physical models](../../vendor/sloop3-fm1/engine/phys.c#L55-L56) and the [sample bank](../../vendor/sloop3-fm1/engine/sample.c#L11-L31) have state outside it. Two `gb_sound` allocations alone aren't proof of isolation.

- **Lower risk: ANALOG, then DIGITAL if needed.** [VA](../../vendor/sloop3-fm1/engine/va.c#L107-L155) and [FM](../../vendor/sloop3-fm1/engine/fm.c#L12-L62) keep oscillator, filter or feedback state on the voice. Reuse their [engine callbacks](../../vendor/sloop3-fm1/engine/engine.h#L193-L220), math and [once-initialized sine table](../../vendor/sloop3-fm1/engine/common.c#L2-L17). The [full registry](../../vendor/sloop3-fm1/engine/engines.c) references every engine; a reduced build must preserve the IDs used by `gb_ev` or map them explicitly.
- **Not just `render`.** [Starting a voice](../../vendor/sloop3-fm1/engine/sound.c#L190-L230) distinguishes fresh starts from retriggers and seeds noise from note and allocation history. [Track updates](../../vendor/sloop3-fm1/engine/sound.c#L81-L140) and [voice rendering](../../vendor/sloop3-fm1/engine/sound.c#L449-L565) supply LFO, pitch, envelope, velocity, gain and release. The bus after `snd_render_voices` is a useful dry comparison point, before [strip processing and limiting](../../vendor/sloop3-fm1/engine/sound.c#L645-L777). The lab's Raw switch does **not** expose this tap.
- **Jacquard is a precedent, not an exact LOOM patch.** The [port](../../vendor/sloop3-fm1/browser/jacquard.c#L13-L38) has per-voice state, but [routes, lock masks and clocks](../../vendor/sloop3-fm1/browser/modulation.c#L6-L35) are host-wide. The [earlier experiment](jacquard-experiment.md) distinguished oscillator parity from adapted drive, headroom, envelopes and processing. Drums, choking, samples and slices need a separate migration check.

### LOOM: separate generator, voice and project

The [lab wrapper](../../apps/sound-lab/native/loom.c#L25-L73) owns one initialization, held-note tags and buffers; even its half-block cursor is static. The [firmware engine](../../vendor/fm1-loom/app/engine.c#L64-L96) owns the project playback machinery. A second `synth_t` doesn't isolate [Lace slots](../../vendor/fm1-loom/app/dsp/synth.c#L1396-L1400), [Tulle's pool and voice pointer](../../vendor/fm1-loom/app/dsp/synth.c#L1856-L1858) or [bus scratch](../../vendor/fm1-loom/app/dsp/synth.c#L5908-L5919).

- **Moderate: [Rayon](../../vendor/fm1-loom/app/dsp/synth.c#L607-L747)** is a compact mono FM generator inside a large translation unit. Its [parameter preparation](../../vendor/fm1-loom/app/dsp/synth.c#L5043-L5051), velocity, ratios, feedback, tine decay and optional operators matter. The [recipes](../../vendor/fm1-loom/tools/presets/rayon.py#L20-L43) illustrate the boundary: even `rayon` has a filter and send; `mellow ep` adds tremolo and Tape. A bare generator isn't either finished patch.
- **Higher: [Knit](../../vendor/fm1-loom/app/dsp/synth.c#L901-L955)** produces width within one voice. Panning a mono sum cannot recover it. A useful second test after Rayon is `dusty pad` with Width at zero and at its factory setting. Preserve both channels through filters and the mixer. [Tape can change pitch upstream, and FX1 can feed FX2](loom.md#effects-one-catalog-different-owners); a post-mix replacement isn't equivalent. See the [candidate survey](loom-synthesis-engines.md) for other engines, noting its earlier revision.

### PEAK: preserve a complete instrument first

**High risk to split into generic voices.** [Patch arrays, current part, voices and cooked state](../../vendor/peak-fm1/app/dsp/engine.c#L19-L89), [queues](../../vendor/peak-fm1/app/dsp/engine.c#L1500-L1516), [sequencer](../../vendor/peak-fm1/app/dsp/seq.c#L6-L38), [tables and ownership](../../vendor/peak-fm1/app/dsp/engine.c#L1833-L1889) and [effects](../../vendor/peak-fm1/app/dsp/fx.c#L14-L49) all have persistent state. Initialization assumes fresh static storage. Native split divides the voice budget, and the first sound owns the [shared spatial effects and ordering](../../vendor/peak-fm1/app/dsp/fx.c#L382-L461). It is not two independent PEAKs.

Keep its allocator, stereo pan, audio-rate FM, modulation and FX together for the first port. The [dedicated LFO-to-filter knob](../../vendor/peak-fm1/app/dsp/engine.c#L184-L187) has a signed-square response over four octaves; the [matrix](../../vendor/peak-fm1/app/dsp/engine.c#L218-L234) scales filter depth linearly over eight. They [add](../../vendor/peak-fm1/app/dsp/engine.c#L744). A generic connection with the same number would change presets. Preserve the lab's expanded patches, latch-off policy and full eight voices rendered serially when using it as the comparison target.

## What can be shared?

| Reuse or centralize                                            | Keep explicit ownership or adapt                                                                                               |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Audio frame timeline, tempo, event delivery and stereo summing | Engine update cadence, buffers already rendered, note tracking, allocation policy and tails                                    |
| Verified immutable tables, recipes, math and DSP code          | Per-part patch, random stream, controller state, smoothing history and mutable caches; per-voice phases, envelopes and filters |
| Signal evaluation primitives where behavior matches            | Trigger scope, transfer curve and target mapping. Code reuse doesn't imply sharing phase.                                      |
| Effects algorithms and routing machinery                       | Intrinsic patch processing, user track inserts and intentionally shared returns are distinct lifetimes.                        |

**Memory:** [SLOOP's build](../../vendor/sloop3-fm1/browser/build.py#L45-L58) reserves 1 MiB and [PEAK's](../../apps/sound-lab/native/build-peak.sh#L16-L25) starts at 2 MiB. These are module settings, **not** marginal costs. For scale, [SLOOP's full FX array](../../vendor/sloop3-fm1/engine/engine.h#L331-L341) is 79,136 `int16` entries before any overlap; PEAK's two 30,870-entry delay lines alone use 123,480 bytes. Track code/data, once-only initialization, persistent part/voice state, bounded pools, scratch and stack separately. Only scratch with non-overlapping lifetimes can be borrowed without affecting another part. No integrated capacity estimate yet.

**Building:** [LOOM](../../apps/sound-lab/native/build-loom.sh) and [PEAK](../../apps/sound-lab/native/build-peak.sh) use different base headers. Their hosts define the same link-visible names (`init`, `render`, `tempo`, `plat_lock`, etc.). Compile dependencies with isolated includes and private symbols; renaming exports doesn't isolate statics. Preserve math flags and generated inputs. [SLOOP notices](../../vendor/sloop3-fm1/browser/LOOM-NOTICE.txt), [sample credits](../../vendor/sloop3-fm1/assets/CREDITS-SAMPLES.txt), [LOOM's per-file inventory](../../vendor/fm1-loom/LICENSING.md) and [PEAK/base notices](../../apps/sound-lab/public/NOTICES.txt) matter. The full lab LOOM link includes GPL-3.0-only code; selecting MPL-covered files doesn't by itself establish the license of a new combined binary. Audit the actual dependency closure, modifications, generators, assets and corresponding source before distribution.

## Keep the instrument contract, not its wire format

The [sequencer session](../../apps/sequencer/src/session.ts) edits a detached score or live instrument; it does not render or time each note. Preserve validation, inspectable data, atomic edits, audition, position observation and [gesture continuity](../decisions/013-preserve-sounding-gestures.md). [Command packing](../../packages/instrument/src/commands.ts), [asset loading](../../packages/instrument/src/audio.ts), [worklet staging](../../packages/instrument/assets/worklet.mjs) and the [native bar split](../../vendor/sloop3-fm1/browser/adapter.c#L192-L235) assume SLOOP. Reuse their behavioral tests, not their ABI by default. In particular, porting voices alone doesn't reproduce the native clock, pattern locks, queued replacement, ratchets or drum behavior.

[Current modulation](../decisions/012-modulation-as-parameter-values.md) already accepts anonymous signal descriptions on five Jacquard targets. Equal descriptions can align to common clocks; editing one doesn't edit the other. Named shared sources, summed routes and dependency ordering are **new semantics**, not merely exposing a hidden feature.

## Step 1: dry ANALOG comparison

**Measured** on the [private runtime](../../packages/runtime/README.md) added against Plaything `7fa3d87`, SLOOP `74f5a83`, Emscripten 7.0.5-git and Node 24.21.0. Run `pnpm --filter @plaything/runtime compare` after the explicit WASM build. The [probe](../../packages/runtime/reference/probe.c) uses the original preset application, allocator, voice renderer and mixer. It takes both channels of the track-0 bus before the strip, with sends zeroed. The [experimental part](../../packages/runtime/native/runtime.c) uses the original VA callbacks and envelope helper but its own part state, note handling, block preparation and summing. Both WASMs use the browser math flags, no fast math.

**82,368 stereo frames matched exactly** by numeric float comparison at 44.1 kHz, in 64-frame blocks. The [four runs](../../packages/runtime/reference/compare.mjs) start MIDI 60 at velocity 32, 110, 111 or 127. The latter three follow one silent block. Each includes a live cutoff change, overlap with 67, retrigger while held and during release, then release to silence. Velocities 110 and 111 straddle the native extra filter accent. SLOOP prepares the default envelope during initialization, then applies the preset; the first immediately triggered block and a note after a silent block therefore need different preparation. The runtime preserves that order.

Two local rebuilds produced the same 10,987-byte WASM. A separate Node test exercised the worklet class with a stub port, not a live browser. No listening verdict, timing or marginal memory measurement. This checks one dry recipe and selected gestures, not the processed factory preset, overflow/stealing or independence of multiple parts.

## Step 2: two ANALOG parts

**Measured** on the step 2 changes against `595e125`, with the same pinned SLOOP source, compiler, Node version and 44.1 kHz configuration as step 1. Run `pnpm --filter @plaything/runtime test` and `pnpm --filter @plaything/runtime compare` after rebuilding the [private runtime](../../packages/runtime/README.md).

- **412,992 stereo frames per part matched exactly** in the [dry comparison](../../packages/runtime/reference/compare.mjs). One runtime instance rendered both parts together. For comparison only, each had a separate original-engine instance playing that recipe on track 0. This matches the allocation histories needed for WARM PAD's voice-local noise seeds; a shared native SLOOP allocator wouldn't have the same history.
- Each part repeated the 82,368-frame gesture sequence above. A further 330,624 frames per part covered eight voices, steals including a released voice, held retriggers, a cutoff edit on the pluck, sustained pulse-width modulation on the pad and release to silence. The pad restarts the sine phase on a new phrase without overwriting the previously prepared LFO value.
- [Isolation checks](../../packages/runtime/test/runtime.test.mjs) compared solo taps with the same parts together, then exchanged physical slots to reverse rendering order. Taps stayed identical across overlapping pitches, local voice pressure, replacement and reset. Both mix channels matched the float sum with fixed 0.25 gain per part. Scheduled and late events, generation checks, partial buffers and queue overflow were exercised in Node.

This establishes independence for these dry parts and event sequences, not arbitrary firmware, processed patch parity, a listening verdict or browser deadline performance. The two free-rate recipes don't test tempo-synchronized DSP.

## Step 3: Rayon alongside ANALOG

**Measured** on the changes against `1def28c`, with SLOOP `74f5a83`, LOOM `052be23`, base `3d3fb89`, Emscripten 7.0.5-git and Node 24.21.0. See [rebuild, comparison commands and provenance](../../packages/runtime/README.md). All three dry parts run in one WASM instance. The two engines share the host's cadence, event delivery, slot lifecycle, per-part buffers and stereo sum. They don't share a voice definition, allocator or envelope implementation. The 64-frame interval happens to fit both engines; LOOM's full 256-frame effects timing wasn't needed for the dry part.

### Fidelity and isolation

- The [generator probe](../../packages/runtime/reference/rayon-probe.c) compared **76,800 mono samples exactly** with the original static LOOM functions. Four cases at 110–880 Hz, varied prepared velocity, ratio, edge, fall and key scaling, 300 chunks each, changing brightness after 100. This checks the two-operator algorithm, not Stack or Layer.
- **179,200 stereo frames matched exactly** between the packaged Rayon tap and the original unbussed voice with LOOM's generated factory `rayon` preset (level 100, pan 64, sends discarded). [Four fresh strikes](../../packages/runtime/reference/rayon-compare.mjs): MIDI note/velocity 60/100, 42/80, 78/120 and 64/127. Brightness 58 → 97 at chunk 40, release at 200, silence by the end of 700 chunks. This includes the LP12, envelope, gain and slew, not the LOOM project mixer.
- Both SLOOP taps retained the [step 2 result](#step-2-two-analog-parts) with a third Rayon note triggered. In [separate isolation tests](../../packages/runtime/test/runtime.test.mjs) all three parts sounded concurrently. Taps matched in reversed slot order, including live edits, pressure and replacement in both directions. The mix matched the sum rounded to float32 at each addition, not necessarily a bit-identical sum across orderings.
- **Known difference:** Rayon has its own eight-voice pool. It immediately reuses a stolen slot rather than fading before starting the pending note. Pressure tests check isolation, not native allocation parity. Listen specifically for clicks. No wet patch comparison or listening verdict.

### Cost on the test machine

Two builds produced the same 16,325-byte WASM. A temporary build with linker symbol exports measured 21,282 bytes between `__global_base` (1,024) and `__data_end` (22,306); `__heap_base` was 87,856, including alignment and reserved stack. Linear memory is fixed at 1 MiB. These figures exclude compiled machine code and JS allocations.

| wasm32 layout (temporary C `sizeof` probe)         |          Bytes |
| -------------------------------------------------- | -------------: |
| ANALOG voice / part (8 voices + 8 tails and track) |    300 / 5,268 |
| Rayon voice / part (8 voices)                      |      120 / 968 |
| One replaceable slot / all three slots             | 5,272 / 15,816 |
| One stereo 64-frame tap / three taps plus mix      |    512 / 2,048 |

The fixed union pays for the largest part in every slot, so each additional slot plus its tap would currently cost 5,784 bytes regardless of the selected preset. Selecting Rayon doesn't release the difference. Revisit this before putting a large self-contained engine such as PEAK in that union.

**Timing smoke check, not a browser deadline test.** Apple M5 Max, macOS 26.6.2. Temporary Node driver, real [processor class](../../packages/runtime/assets/worklet.mjs) with stub port and preallocated stereo output. Timed whole `process()` calls with `performance.now()`, not message delivery or device scheduling. After 1,024 warmup calls, measured 8,192 × 128 frames at 44.1 kHz. Every 512 calls, play 60/64/67/71 on all parts at velocity 100, change both cutoffs and brightness to 96 at offset 64 and 45 at 128, release at 192 and let tails render. Mean 0.0128 ms, p99 0.0248 ms, maximum 0.0450 ms; none exceeded the 2.90 ms quantum. This measures one machine and workload, not worst-case load, UI contention or browser/device stability.

## Step 4: Sound Lab Runtime A/B

**Implemented and exercised against `a57d920`** with the step 3 pins and toolchain. [Runtime A/B](../../apps/sound-lab/README.md#runtime-ab) uses one lab-only processor. A runs three independent original dry references built from the SLOOP and LOOM comparison sources; B runs the existing three-part WASM from step 3. Linked notes and controls arrive on one port. Solo and A/B operate on eight post-render outputs (two mixes and six taps). Solo retains the same per-part gain as the mix. The regular 551-preset path is separate: its Raw mode still includes processing.

- [Node tests](../../apps/sound-lab/test/runtime.test.mjs) exercised the built WASMs and actual processor with a stub port. Both stereo mixes and all three pairs of taps agreed exactly for a 60/64/67 chord at velocity 107, live cutoff and brightness edits, releases and panic. Replacing TRAP PLUCK with Rayon during MIDI 60 at velocity 81 matched a fresh attack while both untouched taps matched a control run.
- In muted Chromium 153.0.8010.12, the production Vite build ran via intercepted HTTPS requests, using blob URLs for the bundled worklets. Checked signal on both sides, monitor gains for solo and mix, a held pitch through replacement, reload, panic, audio restart across modes and retaining a preset note. MIDI connection was simulated. The [step 3 timing](#cost-on-the-test-machine) excludes the three extra references and monitor graph.
- **Listening report:** Andy described the three dry translations as sounding “like perfect translations to me” in Runtime A/B. No audible discrepancy reported. This is a listening judgement, not a claim of identical processed patches. Specific gestures, including whether Rayon hit its voice limit, weren't recorded. The known steal behavior remains a separate caveat.

## ANALOG Phases A and B

**Measured** against Plaything `e1b28c8`, SLOOP `74f5a83`, Emscripten 7.0.5-git and Node 24.21.0. See the [reproduction commands](../../packages/runtime/README.md#verify). The diagnostic browser renderer matches shipped PCM for all 22 factory ANALOG entries plus `INIT` in short cold and dirty-reload gestures. The diagnostic also compares captured patch fields and send targets across reloads; the shipped renderer independently verifies audio, not internal fields.

Two fresh original renders matched exactly for the gain probe. At 44.1 kHz the 196,608-frame window includes MIDI 60 at velocity 96 from frames 1,024 to 45,056 and the subsequent decay. Peak / RMS across both channels:

| Preset     | Voice bus       | Dry monitor × 0.25 | Post-track      | Browser Raw     |
| ---------- | --------------- | ------------------ | --------------- | --------------- |
| INIT       | .24349 / .04856 | .06087 / .01214    | .12052 / .02403 | .12052 / .02403 |
| SUB BASS   | .15400 / .04791 | .03850 / .01198    | .07622 / .02371 | .07622 / .02371 |
| TRAP PLUCK | .40514 / .02582 | .10128 / .00645    | .20053 / .01278 | .20053 / .01345 |
| WARM PAD   | .13206 / .03042 | .03301 / .00761    | .06537 / .01506 | .09121 / .01761 |

The linked limiter gain stayed at 1 in these single-note runs. Track level 0.7 and center pan pass about 0.495 of the voice bus to each channel; master 0.5 and mix gain 2 give unity net gain in this workload. That makes the native dry contribution about 5.9 dB above the lab's quarter-gain Dry monitor before returns. The sends raise RMS on the two wet presets; the pad's peak also rises. Full should match Raw at the same post-render Level without any quarter gain. This probe is not a hot chord or a tail-floor test.

With the captured bank, the runtime matches the original pre-strip tap for **12,288 cold and 12,288 post-replacement frames per preset** for `TRAP PLUCK`, `WARM PAD`, `SYN BRASS` and browser `INIT`. Replacement uses a fresh original dry probe as the target (local reset, not running-rack replacement). Tests also check a LOOM neighbor stays independent through replacement. All **412,992** previous SLOOP dry frames per part still match exactly, as do the previous Rayon comparisons. Knit Dry A/B still passes. Unsupported voice settings reject before replacing the part; not all bank rows can run yet. No Full runtime was involved in these dry comparisons.

## ANALOG Phase C

**Measured** in the Phase C working tree against `e1b28c8`, SLOOP `74f5a83`, Emscripten 7.0.5-git and Node 24.21.0. At 44.1 kHz the [offline comparison](../../packages/runtime/reference/full-compare.mjs) matched **4,718,592 endpoint channel samples** exactly across 18 cold runs of 131,072 stereo frames each. Diagnostic builds also matched the voice and post-track taps. The tested cases include immediate and delayed factory attacks, silent and soft INIT, level/pan smoothing, each return alone, both factory send combinations, and reducing delay input to zero after the first repeat. The hot INIT chord reached the same linked limiter floor (0.509002) on both sides. The [Full worklet test](../../apps/sound-lab/test/full.test.mjs) uses both actual WASMs and includes linked edits, tempo, note release and panic.

The shipped runtime uses 1 MiB fixed linear memory and one native rack, with 197,334 bytes reserved for the two FX memory arrays. Full retains the local eight-voice allocator, so the result does not establish reference allocation under pressure, edited insert or slicer coverage, multitrack parity, or browser render deadlines. Andy reported that TRAP PLUCK and WARM PAD sounded good. A level difference against Presets was explained by Matched (TRAP PLUCK +5.1 dB), not Full, which follows Raw.

## ANALOG Phase D

**Measured** against Plaything `009b139`, SLOOP `74f5a83`, Emscripten 7.0.5-git and Node 24.21.0. The [bank comparison](../../packages/runtime/README.md#verify) returned **23/23 exact Dry voice buses and Full PCM runs**, 131,072 stereo frames per preset at 44.1 kHz. Each run includes an immediate attack, overlapping notes released in both orders, a held-key retrigger, the 110/111 filter-accent boundary, and an approximately 1.16-second hold followed by 1.07 seconds of decay. Both shipped lab comparison paths were used; the optional diagnostic builds also matched pre-strip and post-track samples. Per-preset results print on demand with `full-compare.mjs --bank`.

Factory mono fallback, glide, pitch envelopes, native modulation and strip distortion are now represented in the experiment. This is one-part live-key evidence, not a claim that every release fully decayed or every slow LFO completed a cycle. Unison and edited strip options are covered separately below; cross-track pressure and a shared Full rack remain later work. Andy reported that the bank sounded good and confirmed live preset changes were much better.

## ANALOG Phase E

The linked Full editor uses the native ANALOG bounds, the same SLOOP control mapping as Presets, and one command stream to both engines. It exposes oscillator and filter parameters, ADSR/depths/trim, native LFO controls, poly/mono/legato/unison, distortion, all eight inserts, gate/stutter slicer, level/pan, DJ filter, and all three sends and bypasses. The pinned `SP_ALLOC` field has no active DSP path and is not exposed. Dry remains a tap comparison; sequencer locks, performance/master gestures, a shared Full rack and production integration are outside this phase.

**Measured** against Plaything `bb8d661`, SLOOP `74f5a83`, Node 24.21.0 and Emscripten 7.0.5-git. The [linked real-WASM check](../../apps/sound-lab/test/full.test.mjs) matched both outputs through the scripted topology and held edits, including priority, unison count changes, >8 poly voices, LP/BP/HP, oscillator and LFO waves, envelope sync/depths, each insert, bypass, DJ filter, gate/stutter, a tempo change and release tails. The 23-entry Dry/Full factory checks still matched. This is focused gesture coverage, not a sweep of all values or proof of a shared rack’s pool limits. Manual listening pending.
