# Implementation plan: a Plaything-native WASM runtime

**Planning baseline:** `409b74b` · [Source investigation](research/integrated-runtime.md) · [Architecture proposal](decisions/015-plaything-native-runtime.md)

**First milestone:** play two independent SLOOP ANALOG sounds and a LOOM Rayon sound together through **one AudioWorklet processor, one `WebAssembly.Instance` and one stereo mix**. Change or replace one sound while another sustains. Hear the result in Sound Lab and compare each sound with its reference. A compiled module instantiated three times, three firmware singletons linked once, or three tracks on the existing SLOOP host would each miss part of the test.

Build this experiment alongside `@plaything/instrument` in a new private `packages/runtime` (`@plaything/runtime`). Do not switch the sequencer or sound check, publish a new API, replace the lab's references or change the production firmware pins. Production migration is a separate decision.

**Progress:** First milestone complete. Andy reported no audible difference in the [dry Runtime A/B comparison](research/integrated-runtime.md#step-4-sound-lab-runtime-ab). LOOM Knit `dusty pad` is now selectable for stereo listening: solo one note and sweep Width 100 → 0 → 100. Production playback is unchanged.

**Next milestone:** [Complete SLOOP ANALOG](analog-plan.md) in the private runtime, starting with `TRAP PLUCK` through the full native chain. Cover the 22 factory patches plus browser `INIT`, editable engine behavior and a shared rack. Keep the existing dry comparison. This takes priority over adding more engine families.

## Why this order

- **ANALOG twice** tests the hardest ownership rule with a relatively small engine. Its phase, filter and noise history already live in voices. The surrounding envelope, seed, modulation and note lifecycle still need a home.
- **Rayon next** proves the boundary works outside SLOOP. It brings a different FM algorithm and control preparation without making stereo unison or a whole project mixer the price of entry. DIGITAL is a useful diagnostic if the voice adapter is unclear, not a substitute for this cross-firmware test.
- **Knit then PEAK** test assumptions the first two can't: stereo within one voice and a complete synth with its own allocator, modulation and effects. Keep the original implementations available until replacements earn their place by ear.

See [extraction boundaries and source links](research/integrated-runtime.md#extraction-boundaries). This is an experiment order, not a product engine shortlist.

## First milestone: small, independently reviewable changes

### 1. Make one ANALOG sound playable

- [x] Create the private package with a small native host, an explicit reproducible WASM build, an internal worklet entry and a minimal offline driver for the **same** renderer. Use the pinned SLOOP sources, not the lab's compiled reactor or a sibling checkout. Record source paths, revisions, local changes, compiler flags, generated inputs and notices from the first import. Keep firmware compilation out of ordinary app builds.
- [x] Start with the [VA callbacks](../vendor/sloop3-fm1/engine/va.c), required common math/table initialization and a reduced engine lookup. Adapt only the needed [voice path](../vendor/sloop3-fm1/engine/sound.c#L449-L565). Give an instrument its patch, note ownership, age/seed, envelope and modulation state, bounded voice storage and reset. Preserve fresh starts versus retriggers. Don't import the singleton browser host, sequencer, drum bank, returns or master as prerequisites.
- [x] Use the applied recipe for `TRAP PLUCK`, including gain, filter envelope and trim, with sends disabled for a dry fixture. Keep played MIDI pitch explicit. Support note-on/off, velocity, release, one live cutoff edit and silence/reset. Clearly label any unsupported articulation or processing; don't substitute a similar default and call it a factory match.
- [x] Establish a like-for-like reference: a small offline probe of the pinned source at the track bus **after** `snd_render_voices`, **before** the strip, effects and limiter. Match initialization, gain, seed, pitches, event frames and cadence. Keep probe code outside the vendor checkout. Lab Raw still includes processing and isn't this reference.

**Pass:** a note and release produce finite stereo output, settle to silence, and a held cutoff edit doesn't restart the note. Compare the dry taps before monitor gain. Aim for identical output where the math is unchanged; find the first difference and explain any accepted deviation. Record the dry result separately from the eventual full-patch comparison.

### 2. Prove two independent instruments inside one instance

- [x] Keep the initial boundary private: create a part from prepared patch data; address note, release, parameter edit and reset by part; render a frame interval into caller-owned L/R buffers; retire the part. Start with fixed slots, not a public plugin interface. Distinguish a reusable engine implementation, one playable part and the voices that part currently owns.
- [x] Render at 44.1 kHz. Advance one frame timeline **once per output interval**, not per part. For the initial 128-frame browser callback, run two 64-frame ANALOG blocks. Pass the same interval and tempo to every part. Apply ordered commands at a defined block boundary; document rounding and late-event policy. Don't promise sample-accurate worklet message arrival.
- [x] Add `WARM PAD` alongside `TRAP PLUCK`. Preserve its note velocity, noise and pulse-width LFO. Give each part a stereo tap and sum them with explicit gain and headroom, without adding a second limiter. No code loading, table building, memory growth or unbounded allocation in the render callback. Prepare and validate a replacement before switching it in. Stale events must not act on a reused slot; a full queue must not silently drop releases.
- [x] Render each part alone, then both on the same timeline. Compare the isolated taps, not the louder sum. Reverse processing order. Play the same pitch on both, release just one, change its cutoff, exhaust its local voice budget and reset/reload it while the other sustains. Check a fresh part starts clean and the other part's release still works.

**Pass:** neither processing order nor another part's edits, random draws, steals or reset changes a deterministic isolated tap. The bus equals the expected stereo sum. Demonstrate independent patches and lifetimes, not merely separate parameter arrays. If this fails, fix state ownership before adding a second engine.

### 3. Add LOOM Rayon without importing the LOOM project

- [x] Inventory the exact [Rayon dependencies](../vendor/fm1-loom/app/dsp/synth.c#L607-L747), helpers, math headers and generated preset inputs. Isolate include paths and symbols. Keep a reviewable extraction with provenance rather than linking both lab hosts or rewriting the vendor checkout. Preserve voice-local phase, feedback, velocity/key scaling, ratio and tine decay.
- [x] Compare a basic two-operator `rayon` sound with an original generator tap using the same prepared inputs. Exercise a different ratio and velocity. Add the required native envelope, filter, modulation and gain stages for a playable dry patch. Verify one brightness edit. Don't claim Stack/Layer, Tape, sends or wet preset parity from this result.
- [x] Run Rayon alongside both ANALOG parts. Reuse timing, event delivery, storage conventions and summing, not SLOOP's synthesis semantics by default. Repeat the isolation checks, including replacing a part with the other engine. Measure static memory, incremental part/voice and buffer costs, and render time during a representative chord, edits and release tails. Record host, build, workload, peaks and limitations.

**Pass:** three simultaneously audible parts, independently addressable, in one instance. A non-SLOOP engine required no second playback clock or worklet. Report which code was actually shared, which assumptions failed, and whether the worst observed whole callback fits the ~2.90 ms quantum. A short timing check is not a real-time guarantee.

### 4. Listen in Sound Lab and decide whether to expand

- [x] Add an opt-in lab path. Keep A on the existing reference and let B monitor the experimental runtime, with a simple choice of solo part or combined mix. The reference can use a separate instance for comparison; **all experimental parts must run together in B**. Keep monitor trim outside the runtime. Don't change existing variation IDs, favourites or production playback.
- [x] Get Andy's listening verdict on the dry parts. See the [listening guide](../apps/sound-lab/README.md#runtime-ab) for suggested gestures. For a complete factory comparison, restore equivalent processing in order on both sides first.
- [x] Add a short results entry to [research](research/README.md) with pins, supported patches, comparison points, deliberate differences and memory/timing observations. Keep automated checks focused on isolation, timing and regressions. No recording UI, phrase player or new sequencer in Sound Lab.

**Decision point:** proceed only if the parts remain independent, the sound is worth keeping and the cost looks viable. If dry taps agree but a preset loses its character, investigate the missing voice/FX chain before replacing more DSP. If a port requires most of its original firmware, reconsider that boundary or candidate, not the reliability of the production player.

## After the first milestone

These are ordered questions to answer with working sounds, not prerequisites for step 1.

| Increment               | What would justify keeping it?                                                                                                                                                                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stereo and track mixing | `dusty pad` retains Knit Width before track pan and through both channels. Separate patch level, track gain/pan and monitor trim. Verify mono and stereo material side by side.                                                                                                                                                             |
| Effects                 | Add one persistent lab rack, then distinct sound-owned processing, musician-added track inserts and shared returns with per-track sends. Verify order, explicit zero sends, tails, bypass and preset changes. Preserve Tape pitch coupling and independent state where audible. Sharing code needn't share buffers.                         |
| Shared modulation       | One named slow LFO moves two different engines with different depths/polarities. Changing its rate affects both; replacing one assignment doesn't affect the other. A note envelope still retriggers and releases independently for each note.                                                                                              |
| PEAK                    | First isolate a full PEAK context, including tables, queues, controllers, clock inputs, allocator and FX. Compare `HIGH CHOIR`, `REESE` and an active matrix patch. Then run two PEAKs with different FX and tails. Native split doesn't qualify. Keep eight-voice serial behavior and original processing until measured alternatives win. |
| Broader reuse           | Extract envelopes, filters, effects or voice services only when a second implementation demonstrates matching semantics. Test allocation under pressure, stolen tails, legato and unison. An instrument may still own its internal allocator or articulation.                                                                               |

### Modulation constraints to preserve

- Keep anonymous signal descriptions and allow named score-owned sources. A name establishes identity, not trigger scope. A global motion can share one phase; track and per-voice state must have explicit owners. A global envelope needs an explicit trigger, not an arbitrary last note.
- Allow multiple contributions per destination. Use signed normalized depth and per-connection bipolar/unipolar interpretation. Let the destination define its musical scale, combination, smoothing and limits. Preserve existing absolute ranges, phase/retrigger behavior, native fixed paths and step-lock precedence; don't double-apply factory routes. Test polarity, inversion and saturation before freezing the mapping.
- Later, allow modulation of rate or depth through acyclic dependencies. Reject cycles and invalid scope crossings before applying an edit. Decide separately how names survive queued score replacement, how deleting a referenced source works and how to handle capacity limits.
- Keep the imperative API inspectable and serializable. Save assignments, not running phase or envelope state. Fluid syntax, generation and composition transforms stay outside. These extensions would require revisiting [ADR 012](decisions/012-modulation-as-parameter-values.md); they are not current API behavior.

## Before any production cutover

Keep `Score` and `Plaything` as the caller-facing boundary. Evaluate retaining SLOOP's event scheduler against a replacement **separately** from porting generators. Demonstrate eight assignable tracks, synth and drum behavior, assets, locks, independent loops, queued bar changes and [sounding gesture continuity](decisions/013-preserve-sounding-gestures.md) against the existing package tests. Check declared device/rate support, worst-case load, source availability and license obligations. Document intentional differences and migration of saved state. Update affected decisions and the [architecture index](architecture.md) before switching apps. Until then, the existing instrument remains usable unchanged.
