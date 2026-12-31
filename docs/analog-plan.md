# Complete SLOOP ANALOG in the experimental runtime

**Status: Phase D is ready for Andy’s factory-bank listening pass. Do not start Phase E yet.** Baseline: Plaything `0f91bc5` on `runtime-poc`, SLOOP `74f5a832059032be4c7ca046991bbf6dbd070312`. This extends the [first dry milestone](runtime-plan.md). The [reference and dry measurements](research/integrated-runtime.md#analog-phases-a-and-b) and the [factory-bank results](research/integrated-runtime.md#analog-phase-d) apply only to the tested comparisons, not production. [ADR 015](decisions/015-plaything-native-runtime.md) is still proposed. [Accepted production decisions](architecture.md) stand.

## The listening test we want to pass

Open **Sound Lab → Runtime A/B**, select `TRAP PLUCK`, choose **Full**, and play. A is the original SLOOP browser engine. B is Plaything's integrated WASM runtime. Switch with **1 / 2** during the attack, while holding a chord and after letting go. The level, attack, width, repeats and decay should carry across the switch. Turn the delay send down: old repeats should finish, new notes should stop feeding them. Change presets without cutting another part's ringing chord. Repeat with any ANALOG entry.

Start with **one sound all the way to the speakers** as soon as the reference is trustworthy. `TRAP PLUCK` already matches dry and uses all three sends. It is the shortest route to hearing what the current translation leaves out, including gain. Then use `808 DIRTY` to expose the other half of the problem: mono articulation, pitch envelope, glide and distortion. Don't port another family until the entire ANALOG bank has passed.

There are **22 factory patches plus one browser reference**, not 23 firmware presets. Two factory patches already play dry. That leaves 20 more factory voices and `INIT` to add, but **all 23** need full-path verification.

### Three deliverables, with separate claims

1. **Factory bank:** all 23 selectable entries, native live-key behavior and the complete signal path heard in **Presets → Raw**, including gain, stereo effects, master and limiter. No approximation by EQ, matching or a replacement reverb. Prove one part first.
2. **Playable ANALOG engine:** edit the native synthesis, modulation, articulation and strip options, including options the bank leaves off. Test edits as well as initial values. A complete preset bank alone doesn't establish this.
3. **Integrated rack:** two or three ANALOG parts with independent patch/voice state feeding one shared SLOOP-style mix. Preserve the existing mixed-engine dry experiment. Prove that other engines can coexist without treating their dry taps as finished SLOOP tracks.

A factory sound isn't a snapshot of an entire SLOOP project. The reference is a **specified browser audition**, not hardware speaker output, a particular song, or every possible performance effect. Sequencing, drums and sidechain triggers, arp, automation/locks, project transitions, external assets, active master performance gestures and production state migration are separate work. Keep the native default path through those stages; don't make undocumented substitutions. A generic user effects rack, public API, shared modulation language and full LOOM/PEAK chains are not prerequisites.

## 1. Freeze the reference before changing the sound

The following are **source observations at the pinned revision**, to verify with the running reference in step A. They explain why a dry match can still sound quieter.

| Comparison                | Original side                                                       | Integrated side                                                                | What it establishes                                                 |
| ------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Existing **Dry**          | One isolated original per part, before the strip                    | One runtime, three pre-strip stereo taps                                       | Voice fidelity and independence, not finished levels                |
| New **Full · one part**   | Fresh original SLOOP browser renderer, track 0, no other input      | Same preset, clocks, controls and initial history, one active part in one rack | Finished preset against Presets → Raw                               |
| New **Full · rack**       | One original SLOOP instance with multiple tracks                    | Multiple ANALOG parts in one runtime, one set of returns and one master        | Routing, interactions, tails and dynamics                           |
| Mixed-engine stress check | Individual dry references; controlled stereo inputs for mixer tests | ANALOG alongside Rayon/Knit                                                    | Isolation and stereo handling, **not** native cross-firmware parity |

**Never sum separately limited instances to construct Full A.** A limiter responds to the combined peak. Delay feedback, chorus phase, return history and any nonlinear master processing would be wrong too. Likewise a post-limiter mix cannot be decomposed into independent wet solos. For a finished solo comparison, run a real one-input rack on both sides.

### Exact one-part starting conditions

Follow [Sound Lab's load and note path](../apps/sound-lab/assets/reference.mjs#L36-L97), the [browser renderer](../packages/instrument/assets/worklet.mjs#L536-L563), [adapter](../vendor/sloop3-fm1/browser/adapter.c#L458-L540) and [preset loader](../vendor/sloop3-fm1/app/presets.c#L41-L73). Don't infer the result from a displayed knob value.

- **Fresh Raw:** use the existing full SLOOP module with the same renderer and constructor argument `1` as Presets. No saved variation, bypass, matching gain, fine trim or additional effects. Start from identical cold histories. The constructor initializes, sets `mix_gain(2)` and `master(0.5)`, renders one priming block and discards it. Then load the preset, apply any deliberate edits and set tempo. Verify the exact first audible block; don't align waveforms after the fact.
- **Timing:** 44,100 Hz, 64 frames per native block, two blocks per 128-frame callback. Start at 120 BPM; test tempo changes through the actual browser path. Keep event order, silent lead-in and elapsed samples identical. Render through silence. The native mixer prepares the next block's envelope/LFO state **after** rendering the current one. Neither bypassing the strip nor taking a tap may tick a part twice.
- **Keys:** same MIDI pitch on both sides, velocity 1–127, explicit release, same owner and order for simultaneous events. `PX_TRANS` is separate track metadata; the [live browser path](../vendor/sloop3-fm1/browser/adapter.c#L624-L636) does not automatically apply it. Play bass sounds lower by hand. Patch glide is not a sequencer slide. Test the actual velocity boundary for accents rather than forcing a pattern accent.
- **Levels:** track level starts at `0.7`, pan `0.5` in native units. Preserve preset gain, trim, velocity, unison scaling and native pan law. A browser master argument of `1` is **not** a direct native master setting of `1`. Don't collapse master and mix gain into one constant: smoothing and limiter placement matter. Verify actual values and targets at initialization, load and steady state.
- **Output:** keep float taps for diagnosis. At the comparison endpoint reproduce native rounding to signed 24-bit PCM and browser division by `8,388,608`. Inspect the unattenuated endpoint before monitor gain. Apply the same safe monitor Level **after** each full output. Never drive the strip or limiter with the dry lab's `0.25` multiplier. Keep that existing multiplier on Dry only (roughly −12 dB, including solo). Don't compensate individual patches by ear to make a comparison pass.
- **Effects:** capture allocated buffers, current and target sends, delay time/sync/feedback/damping, reverb parameters, chorus rate/depth/phase and master flags after browser setup and tempo. Check the native starting points (at 120 BPM: delay 375 ms, feedback 0.45, damping 0.3; reverb feedback 0.82, damping 0.35; chorus depth 0.5, rate 0.6) against that capture. Don't assume `snd_init` alone yields the browser result.

**Two different reloads:** ordinary Presets constructs a fresh renderer on load. A track change in a running SLOOP rack cuts that track's voices and stolen tails and resets specific state, but shared returns keep decaying. Test both. Name them **Restart comparison** (both racks fresh) and **Replace part** (both racks keep running). Don't compare one with the other.

## 2. Bank and coverage map

The [factory rows](../vendor/sloop3-fm1/app/preset_data.c#L9-L30), [bank map](../vendor/sloop3-fm1/app/preset_data.c#L205-L210), [row format](../vendor/sloop3-fm1/app/presets.h#L10-L23) and [browser reference](../vendor/sloop3-fm1/browser/reference.h#L5-L14) define the population. IDs below are SLOOP source IDs at this pin, **not** runtime slots or the old four-recipe indices. The browser uses `gb_npresets` for `INIT`; don't assume 194 at another revision.

These are test priorities from stored settings, not measured results. **D** = strip distortion, **C** = chorus send, **E** = delay/echo send, **R** = reverb send. A dash means none of those four, **not** that the mixer and limiter disappear. Every row gets both dry and full checks.

|  ID | Entry      | Mode      | D/C/E/R | Listen or test particularly for                                        |
| --: | ---------- | --------- | ------- | ---------------------------------------------------------------------- |
|   0 | 808 BOOM   | Mono      | D       | Pitch envelope, glide across a wide interval, low-end decay            |
|   1 | 808 DIRTY  | Mono      | D       | Stronger pitch dive, velocity into distortion, overlapping keys        |
|   2 | SUB BASS   | Mono      | —       | Clean level reference, glide and return to previous key                |
|   3 | 808 SLIDE  | Mono      | D       | Glide timing vs note spacing; don't inject sequencer slides            |
|   4 | ACID 303   | Mono      | DER     | Filter envelope, hot attacks, distortion feeding repeats               |
|   5 | PLUGG BASS | Mono      | R       | Pitch transitions with reverb alone                                    |
|   6 | REESE      | Mono      | CR      | Slow filter LFO, beating, stereo width after the strip                 |
|   7 | WOBBLE     | Mono      | DR      | Deep filter modulation, phrase restart and distortion                  |
|   8 | FUNK BASS  | Mono      | R       | Filter sweep on short, detached and overlapping notes                  |
|   9 | G-FUNK LD  | Poly      | ER      | Fading-in pitch LFO, poly glide, changing intervals                    |
|  10 | TRAP PLUCK | Poly      | CER     | First complete path: transient, all returns, stereo decay              |
|  11 | SYN BRASS  | Poly      | CER     | Chord attack and filter envelope                                       |
|  12 | SUPERSAW   | Poly      | CER     | Glide and width; stored detune does **not** select unison              |
|  13 | WARM PAD   | Poly      | CER     | Noise seed, PWM/shape LFO, slow attack and overlapping tails           |
|  14 | DARK STR   | Poly      | CER     | Sustained chord balance and release                                    |
|  15 | ATMOS PAD  | Poly      | CER     | Noise and slow pitch movement over a full cycle                        |
|  16 | PAN FLUTE  | Poly      | CER     | Breath attack and delayed pitch modulation                             |
|  17 | FAT LEAD   | Poly      | ER      | Filter envelope and glide on successive notes                          |
|  18 | MONO BASS  | Mono      | DR      | Bass protection, retrigger and filter envelope                         |
|  19 | PWM LEAD   | Poly      | CER     | PWM waveform with a **pitch** LFO and fade, not a shape route          |
|  20 | SAW BASS   | Mono      | DR      | Filter articulation into distortion                                    |
|  21 | SINE PAD   | Poly      | CER     | Quiet attack, noise floor and long return tail                         |
| 194 | INIT       | Reference | —       | Browser's explicit saw settings, neutral trim and immediate zero sends |

No factory ANALOG row explicitly selects unison, legato, a non-default filter type, an insert algorithm or a slicer pattern. **Test those with deliberate edits**, not by guessing from a name. Distinguish oscillator detune from unison detune, the VA filter's drive from strip distortion, and native LFO routes from the separate browser modulation system.

### One source for recipe data

- Build a small **explicit, offline** extraction against the pinned loader. Enumerate the ANALOG map plus the `INIT` branch. Capture the applied patch after defaults, all engine values, ADSR, envelope destinations, LFO settings, mode/priority/limit/glide, gain, trim, protection, filter, distortion, insert/slicer state and send targets. Preserve transpose and any performance metadata separately. Record source, ID, name, revision and parameter ranges. Capture the distinction between a jumped value and a target, not transient signal history.
- Prefer compact generated native data and a small matching catalog for the private renderer/UI. Reuse current catalog identities (`sloop:<id>`) where possible. Don't parse firmware source with regexes, hand-copy 22 patches, ship the whole app registry or make runtime depend on Sound Lab JSON. If directly compiling the pinned rows and loader is smaller and cleanly separable, use that instead; maintain one authoritative path, not two banks.
- Compare the loaded runtime state to an **independent original browser load** for every row. Flag missing fields, duplicate IDs, wrong engines, unknown extras, changed defaults or invalid ranges. Keep `INIT` distinct from a blank `gb_patch_default`. Test loading after a very different previous patch, not only into zeroed memory.
- Preserve the two existing ANALOG names and both LOOM selections. Separate catalog identity from three fixed physical slots, native engine IDs and per-slot generations. Validate a complete replacement before touching the old part. Invalid selections leave it sounding. A catalog expansion must not allocate a voice pool or effects rack per recipe.

## 3. Signal path and ownership

Use the pinned [voice and mix loops](../vendor/sloop3-fm1/engine/sound.c#L484-L776), [track effects](../vendor/sloop3-fm1/engine/trackfx.c), [returns](../vendor/sloop3-fm1/engine/fx.c) and [master](../vendor/sloop3-fm1/engine/master.c) as the specification. Preserve sample order, channel layout, precision and history before optimizing.

```text
live events → part patch, keys, modulation and allocation
  → VA voices: oscillators/noise → native drive/filter and amplitude path
  → sum with patch gain, trim and voice tails                         [voice bus]
  → slicer → distortion → insert → track DJ filter                   [strip]
  → smoothed level, equal-power pan and applicable ducking           [track out]
      ├─ stereo dry → texture ─┐
      ├─ stereo delay send ────┼─ master_pre → dry + fx_render ─┐
      ├─ stereo reverb send ───┘                                 ├─ stereo mix
      └─ mono chorus send → stereo chorus ───────────────────────┘
  → combined stereo mix → master_post → master × mix gain
  → native safety / optional speaker path → linked stereo limiter
  → 24-bit browser output → A/B monitor Level
```

The diagram shows destinations, not permission to reorder the loops. Specifically:

1. Keep track buses stereo even when the voice sum is centered. Advance smoothers and slicer clocks when no voice is active; process native insert tails on zeros. Capture pre-strip samples **before** the in-place mixer mutates them.
2. Accumulate dry and sends **after** track processing, level and pan. Chorus takes `(L + R) / 2` before its send gain. Delay and reverb receive left and right buses; preserve the native reverb's internal mono feed and stereo output. Keep delay cross-feedback, line formats, timing and damping. Explicit zero is not an absent value.
3. On the rack, add any native texture to dry, then call the equivalent of `master_pre` with dry and delay/reverb inputs, render delay/reverb, then chorus. Preserve `master_post` order (DUST, punch-in, master DJ filter) and native bypass defaults. The factory test does not turn on performance effects just because they exist. Check shared storage before enabling effects that borrow delay memory.
4. Preserve the end-of-block track update and block counter, smoothed master, finite-output protection, speaker-mode flag, linked peak detector, gain recovery, soft knee and conversion. Compare both channels. Never limit per part and then again on the bus.

| Owner         | Mutable state                                                                           | Lifetime and invariant                                                                                  |
| ------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Voice         | Oscillator phases, filter, envelope, glide, pitch, random state, gain, stolen tail      | Begins/retriggers according to native rules, not a blanket reset on key-down                            |
| Playable part | Applied patch, held-key stack/owners, local voices, LFO and prepared mod values         | Two copies of one patch are independent; edits don't reinitialize unrelated state                       |
| Track/slot    | Strip histories, insert/slicer, level/pan/send smoothing and routing                    | Follows the native load/reset rules; distinguish patch defaults from ongoing mix settings               |
| Rack          | Return lines, feedback, chorus, master, limiter, shared FX pools, tempo and block clock | One per compared mix, runs through silence; never cleared by an unrelated patch change                  |
| Host          | Bounded event queues, slot generations, buffered remainder, error reporting             | One integrated instance, one shared frame number; commands apply at the next eligible 64-frame boundary |
| Lab           | A/B side, monitor Level, held physical inputs and transient UI edits                    | Not part of a patch or DSP gain; no state leaks into Presets or production                              |

**Reuse native code where it fits.** Keep [VA](../vendor/sloop3-fm1/engine/va.c) and common math intact. First try a narrow, explicitly owned mixer context using the original strip/return/master code with the runtime supplying pre-strip buses. Audit everything `snd_mix` reads or advances, including activity masks, peaks, clocks and `tracks_tick`. If it requires a second allocator, project host or duplicate control tick, extract the relevant passes into private runtime sources with provenance instead. Don't ship two synths in B or reimplement the effects in JavaScript.

**Audit hidden state before enabling the rack.** `trackfx.c` uses static histories and shared stutter/modulation pools; `gb_blocks`, speaker history, scratch buffers and some effect lines are not automatically private just because there are two `gb_sound` structs. Identify every mutable global, reset call and buffer owner. Move persistent state into its proper context or explicitly constrain it to the single rack; reuse scratch only across non-overlapping calls. Test pool exhaustion and reclamation. Do not allocate eight copies of the largest possible rack per voice or part. Measure before choosing a larger fixed WASM memory size.

**An intentional boundary to test:** original SLOOP shares voice pressure and uses a global note age in noise seeding. The current runtime has part-local budgets and seeds. Keep that independence by default. Match cold one-part histories exactly; for rack DSP tests inject identical bus samples or choose deterministic gestures below contention. Separately test real multi-track noise and stealing. Document any audible differences rather than synchronizing parts via a hidden global RNG or declaring multi-track bit parity. If native cross-track stealing proves musically essential, bring that choice to Andy before weakening isolation.

## 4. Implementation sequence

Each step should be independently reviewable and leave the current dry comparison usable. Pause and check in with Andy before starting the next phase. Do not change production bindings or vendor pins.

### A. Establish the full reference and capture the bank

- Extend the existing lightweight offline comparisons under `packages/runtime/reference/`. Use the original browser module for final audio. For intermediate taps compile a separate diagnostic build from pinned sources, instrumenting a temporary copy if necessary. Never edit the vendor checkout or add diagnostic exports to production.
- Check the original diagnostic build's final output against the uninstrumented browser renderer. This catches probe errors, missing priming, smoothing and compiler differences before investigating the port. Replay the same short events through freshly initialized references twice to establish determinism.
- Generate the inventory above and verify the loader. Record a compact per-entry status report: source ID, loaded state, dry, strip, sends, full, tail, outstanding difference, listening notes. Produce results on demand; don't commit waveforms, huge snapshots or build a recording UI.
- Measure `INIT`, `SUB BASS`, `TRAP PLUCK` and `WARM PAD` at the voice tap, dry monitor, post-track and full output using the same notes. Report peak and RMS over the same windows and any limiter action. Separate the known quarter gain from real processing changes. No assumption that effects always make a sound louder.

**Exit:** the loader accounts for exactly 22 + 1, the unchanged reference can reproduce itself, and we can explain the gain at each named tap. No runtime DSP change required yet.

### B. Replace the two hard-coded recipes with a prepared bank

- Extend [native runtime](../packages/runtime/native/runtime.c), [renderer](../packages/runtime/assets/renderer.mjs) and the private catalog. Load immutable defaults into mutable part state; keep the current `TRAP PLUCK` and `WARM PAD` dry tests green. Resolve IDs once at load, never look up names inside the sample loop.
- Keep 64-frame scheduling, FIFO for equal times, per-part overflow recovery, stale generation rejection and partial-block behavior. Preserve `cutoff`, Rayon `brightness` and Knit `width` compatibility. Support engine-qualified validated edits, not arbitrary writes into native memory. Don't expose patches in the UI as verified until their required features work.
- Verify `INIT` and the two current recipes with the new data path, both on first load and after replacement. Run another ANALOG and a LOOM part while reloading one slot.

**Exit:** data replaces special cases without changing existing sound or event behavior. Additional rows can be tested without adding switch statements per patch.

### C. First full vertical slice: `TRAP PLUCK`

1. Connect one existing dry voice bus to the native strip with effects initially neutral on **both** sides. Verify level/pan, silence and gain smoothing using `INIT` as the control. Confirm pre-strip samples remain untouched in the diagnostic tap.
2. Enable the original master and final conversion with sends at zero. Test a quiet note and a hot chord. Compare PCM, not just peak level. Resolve any discrepancy here before adding feedback.
3. Test delay, reverb and chorus **one at a time**, then restore the actual factory combination. Compare the impulse position, both channels of the first return, repeated blocks and decay. Keep the native clock running between keys and after releases. Test a send dropping to zero while a tail is audible.
4. Wire a minimal **Full · one part** A/B into the existing lab. Repeat on `WARM PAD` to expose sustained noise and modulation, not just transients. Don't wait for all 23 to ask for a listening check.

**Exit / Andy listens:** `TRAP PLUCK` and `WARM PAD` agree from dry tap to full endpoint under matched conditions. At the same safe Level, switching Full A/B should not produce a loudness jump or move the stereo image. Check against ordinary Raw separately after clearing edits. If Full A itself disagrees with Raw, fix the reference first.

### D. Complete factory articulation, modulation and distortion

- Follow [native note allocation and glide](../vendor/sloop3-fm1/engine/sound.c#L156-L445). Implement mono key history and priority, release of the current vs a background note, fallback, fresh vs reused voice state, poly same-note retrigger through release, glide from the correct previous pitch, rate vs time, limits, protected bass and stolen tails. Verify what is actually active for live keys. Don't invent sequencer articulation.
- Generalize all eight VA controls (wave, oscillator detune, mix, noise, cutoff, resonance, drive, key tracking), ADSR, pitch/filter/shape routing, LFO waveform/rate/phase/fade, destinations and trigger behavior. Keep native units, smoothing, clamping, seed and evaluation order. Keep the first prepared block, phrase restart and idle advancement consistent with the selected reference.
- Add native strip distortion with its history **before** the insert and sends. Distinguish bypassing the stage from reducing oscillator drive. Compare `SUB BASS` → `808 DIRTY` → `ACID 303` to isolate glide, pitch attack, distortion and wet repeats. Test the velocity transition just below/at/above the native threshold.
- Work through `REESE`, `WOBBLE`, `G-FUNK LD`, `PWM LEAD`, `SUPERSAW`, `PAN FLUTE` and the remaining table. Fix the first missing common behavior, then rerun every affected row. No per-preset level fudge or synthesized special-case output.

**Exit / Andy listens:** all 23 entries can be selected in Dry and Full one-part mode. Every entry has loaded-state, dry, full and release results. Andy checks bass articulation, filter motion, delayed vibrato and perceived level. Report any unresolved mismatch by preset and first failing stage.

### E. Complete editable ANALOG beyond the bank

- Reuse [Sound Lab's native control audit](research/sound-lab-controls.md), metadata and [SLOOP edit semantics](../apps/sound-lab/assets/sloop-edit.mjs) where they match. Keep control ranges and dependency rules available without importing the lab. Separate simple held edits from changes in engine/voice topology which require native cuts or a new generation. Preserve a deliberate zero and the last requested value under bypass.
- Exercise native LP/BP/HP, oscillator shapes, envelope and LFO depth combinations, sync/tempo, triggers, polarity, phase and fade. Cover mono priority, poly limit, legato, unison count/detune, spread and stack gain with explicit test settings. Confirm unison scales output rather than changing velocity response.
- Implement and verify the optional strip features: slicer timing and repeat memory, each of the eight native insert selections and its dependent controls, DJ filter, level, pan and three sends. Compare the original default, a representative audible setting, an edit while held, bypass/re-enable and the release tail of each. Preserve the native strip order with several stages enabled together.
- Use a compact linked editor in Runtime A/B; don't duplicate the entire preset browser. Start with cutoff, articulation, distortion, level/pan, send amounts and stage bypasses. Reuse the existing editor for broader controls only when both backends can apply them equivalently. Mark unavailable controls explicitly. No new saved variation format.

**Exit:** a control coverage list distinguishes implemented, intentionally out of scope and unverified settings. No claim of complete editable coverage while a native ANALOG or strip option silently does nothing. Unused factory features need evidence from edited patches, not just a green bank run.

### F. Multiple parts, one full rack

- Map active ANALOG slots to corresponding SLOOP tracks in A. Start with two, then three, including duplicate patches. Send identical gestures to both sides; allow targeted events for tests. Sum in stable slot order; compare reversed **render** order without changing the mix reduction order. One rack tick and one limiter per interval.
- Verify individual track sends, left/right pan, feedback, tail persistence and master gain reduction. With two parts feeding one return, turning one send down must not affect the other input. A louder track may legitimately change the other's **post-limiter** level, never its voice bus. Compare against summed send inputs, not summed finished solo files.
- Exercise the native strip pool limits deliberately. Check state after changing insert type, reassigning a slot or running beyond a delay buffer wrap. Use the value of the native block counter, not wall time, for time-based reclamation.
- Run ANALOG next to `rayon` and `dusty pad` in the existing mixed dry graph. Check stereo Width 100 → 0 → 100 while replacing the neighboring ANALOG patch. For mixer-only tests feed known left-only, right-only and antiphase inputs, including a stereo Knit tap. Do not run LOOM through SLOOP effects by accident or sum unmastered LOOM after a supposedly final limiter. Keep **Full** restricted to comparable SLOOP inputs until mixed routing is deliberately specified.

**Exit / Andy listens:** two independent ANALOG parts and a three-part mix are playable in Full. Test a bass under a pad, change a pluck over both and listen through the decays. Document the difference between isolated part budgets and SLOOP's shared allocator under pressure. Existing mixed-engine Dry still works.

### G. Cost, documentation and decision

- Record WASM size, static data, stack margin, fixed linear memory, bytes per part, shared delay/reverb/chorus buffers, optional insert pools, reference cost and tap overhead. The old dry build's 1 MiB allocation is a baseline, not a promise. Keep memory bounded and preallocated; no growth, object creation, logging or unbounded copying in steady-state audio processing. Prepare modules and assets before playback. Test replacement cost separately from steady-state render.
- Measure silence, one voice, a busy chord with releases, long feedback, three busy parts, edits and repeated replacement. Measure B alone and the whole lab A+B graph separately. Report platform, browser/Node, versions, warm-up, workload, callback count, median, p99, maximum and observed glitches. A 128-frame quantum at 44.1 kHz is about **2.90 ms for the whole graph**, not a per-part budget. A Node loop isn't browser deadline evidence. If B is fine but the reference graph isn't, narrow monitoring rather than changing the sound.
- Rebuild explicitly, rerun the bank checks and document results in [runtime research](research/integrated-runtime.md) with revisions, exact tap names, events, frame counts and limitations. Update [runtime README](../packages/runtime/README.md), [lab guide](../apps/sound-lab/README.md), [notices](../apps/sound-lab/public/NOTICES.txt), handoff and plan status. Distinguish source findings, measured parity, intentional differences and Andy's listening verdict.

**Exit:** no unexplained audible regressions, missing voices, broken stereo, dropped releases, stale edits, shared-state leaks or unbounded memory. If the chain cannot meet timing or sounds wrong, stop and identify the responsible stage. Decide whether to reuse the strip/rack for a second SLOOP engine only after this result. Passing this plan does not authorize production cutover.

## 5. Sound Lab behavior and lifecycle

Keep the existing **Presets** mode the default. Reuse the live keys, touch, MIDI, A/B buttons, shared tempo and Level. No capture, sequencer, programmable auditions, extra browser application or permanent benchmarking UI.

- In **Dry**, keep Solo 1–3 / Hear mix, the current default assignments and post-render switching. In **Full**, use **Single** (one selected ANALOG part) or **Rack** (active ANALOG tracks). Clearly show which tracks are participating. Entering a different graph restarts both sides together; changing **1 / 2** never restarts either side. Don't label a dry track tap a wet solo.
- Use a single worklet message stream and sample clock for corresponding gestures. Keep both outputs rendering even when inaudible. Compile modules before node construction. Avoid worklet-side instance creation on key-down or A/B switch. For a cold restart prepare the replacement graph outside normal audio processing and switch safely. In the one-part comparison, selecting a preset is a live cold restart of both sides; it replays held notes and cuts old tails. This is distinct from a running-rack part replacement. Keep low monitor Level when moving from Dry to Full. Full defaults to Raw and offers explicit Presets-style Matched gain after the limiter.
- A linked parameter edit must validate on both sides or fail visibly. Keep a stale event from hitting a replacement patch. Distinguish invalid, retired, full and overflow-reset results. If delivery diverges between sides, stop the comparison and offer a synchronized restart rather than leaving a misleading A/B.

| Action                                     | Expected behavior to verify                                                                                                                                                                                    |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Switch A/B, adjust monitor Level           | Smooth monitoring only; no change to events, clocks, limiter, returns or patch values                                                                                                                          |
| Note off / sustain release where supported | Native release, tails continue; same-pitch retrigger and late note-off tested separately                                                                                                                       |
| Edit a continuous control                  | Same next native boundary for both sides; preserve voices and apply native smoothing                                                                                                                           |
| Bypass a send                              | Stop new input with native smoothing, let existing energy decay, restore requested value on enable                                                                                                             |
| Replace or reload one slot                 | Validate first, advance generation, cancel its pending commands, follow native track reset rules, replay physically held pitches/velocities in order on that slot only; leave shared tails and neighbors alone |
| Retire a slot / release overflow           | Silence or reset the affected source according to the private event contract; no orphaned gate, no global return clear; surface overflow to the lab                                                            |
| Cold restart / change comparison graph     | Reset both histories, queues and held-input bookkeeping together; no phantom note or old buffered audio in the new graph                                                                                       |
| Esc / panic / fatal processor error        | Immediately silence both monitors, clear held notes and pending events, clear sounding state and effects safely; restart only from known synchronized state                                                    |

## 6. Verification and troubleshooting

### A small set of repeatable checks

Use the existing offline bridge and native probes. Keep only short deterministic regression cases in routine tests. Run the longer matrix explicitly when DSP, recipes, assets or the pin change. Use Andy's listening for musical judgment instead of building automated audition infrastructure.

| Scope             | Stimulus                                                                                              | Required observation                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| All 23            | Cold load, silent preroll, low/middle/high keys and soft/normal/hard strikes, release                 | Correct identity and pitch, finite non-silent output, matching onset, envelope, level, both channels and tail |
| All 23            | Overlap two notes, release in both orders, same-key retrigger in release, chord then silence          | Correct mono fallback or poly overlap, glide, no hung gates or unexplained clicks                             |
| Modulated patches | Long hold over a full slow cycle, rest, new phrase; tempo change on a synced edit                     | Correct phase, fade, retrigger, destination and native timing                                                 |
| Signal path       | All sends zero, each alone, factory combination, impulse on each channel, send cut during decay       | Correct routing, timing, sign, stereo spread, feedback and no truncated tails                                 |
| Gain              | Quiet note, velocity boundary, hot centered and panned chords, loud then quiet                        | Same pre-limiter peaks, linked gain reduction and recovery; no hidden normalization                           |
| Controls          | Min/default/max, edits while held and released, reset, unknown IDs and invalid values                 | Native transfer and smoothing; reject invalid changes without disturbing current state                        |
| Lifecycle         | Same-pitch pressure, stealing, edits queued over replacement, partial blocks, queue saturation, panic | No stale note, stuck voice, double clock or unrelated part reset                                              |
| Rack              | Copies of one patch, opposing pans/sends, simultaneous edits and long tails                           | Isolated pre-send taps, expected shared interaction after routing; compare stable-order sums                  |
| Regression        | Original dry comparisons plus Rayon/Knit and existing lab tests                                       | Old recipes, stereo, saved state, regular A/B and production playback remain independent                      |

Use explicit event frames and velocities in the report. As a starting set, play MIDI 36, 60 and 84 at velocities 32, 96 and 127; add 110/111, intervals and held chords where informative. Start on a boundary and just to either side of it. Include a delayed first strike to catch idle clocks. Let tails run until the **reference** has decayed below a documented floor for a sustained interval, with a bounded timeout flagged for review. Include enough time for a delayed repeat; one silent block isn't proof of completion.

### Find the first difference, not just the loudest one

1. Compare effective patch values, event trace, initial conditions and clocks. Check priming and independent vs shared ages before blaming floating point.
2. Compare the pre-strip voice bus, post-distortion/insert samples, post-pan dry and each send input. Then compare return contributions, combined mix, pre-limiter samples, limiter gain, post-limiter float and final PCM. Use probe-only snapshots for inaccessible stages. If isolating a return, change both sides and restart both histories.
3. Record first unequal frame/channel, peak absolute error, RMS of the difference, per-channel peaks and any non-finite value. For stereo material inspect `L−R` too. Use equality for deterministic matching paths and PCM when feasible. Report first and worst cases rather than only a bank average. Never pass a silent pair without an expected-signal assertion.
4. A mismatch is a reason to investigate, not an automatic rejection of a musically correct port. Separate exact matches, bounded numerical differences with an identified cause, intentional behavior differences and unresolved failures. Document any tolerance with evidence before accepting it. No per-sound time shifting, normalization or arbitrary epsilon to hide errors. Keep deliberate differences audible for Andy to judge.

### Focused listening handoff

Ask for one short pass at each working milestone, not sign-off on 23 spreadsheets. Start quietly, use headphones or a stereo pair, and hold the same gesture when switching sides.

- **First full path:** `TRAP PLUCK`, play short high notes and switch on the repeats. `WARM PAD`, hold a low chord and switch during the swell and release. Is the level jump gone? Does the sound move sideways or lose depth?
- **Bank:** `808 DIRTY` → `ACID 303`, overlap low notes then release the upper key first. `WOBBLE` and `PAN FLUTE`, hold long enough for motion. Does the attack, slide, pulse or delayed vibrato change?
- **Edits:** sweep cutoff, switch filter type, enable unison, turn an insert off and on, reduce one send to zero mid-tail. Does anything restart, click or jump in level unexpectedly?
- **Rack:** sustain `WARM PAD` under `TRAP PLUCK`, add mono bass and replace only the pluck. Listen for lost notes, return cuts and pumping. Record the preset, action, side and rough register of a problem; reproduce it with a small probe only if needed.

## 7. File boundaries and delivery checks

| Area                                                 | Expected changes                                                                                                             | Keep out                                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `packages/runtime/native/`                           | Prepared ANALOG data, independent voice/track state, native processing passes, stereo rack and diagnostics behind test flags | UI state, Fluid, full firmware app and project scheduler                     |
| `packages/runtime/assets/`                           | Private catalog and renderer validation, worklet wiring and explicitly rebuilt WASM                                          | Public runtime selector or new production player                             |
| `packages/runtime/reference/`, `test/`               | Original loader/renderer checks, stage comparisons and focused event regressions                                             | Alternative DSP masquerading as a reference, recording infrastructure        |
| `apps/sound-lab/assets/`, `native/`, `src/`, `test/` | Full A/B host, compact linked controls, dry regression coverage and listening guide                                          | A second independent catalog, changed Presets defaults or saved state schema |
| `docs/research/`, READMEs and notices                | Revisions, generated inputs, results, limits and reproduction steps                                                          | Claims of adoption or unsupported hardware parity                            |

Keep `packages/instrument`, production apps and vendor checkouts unchanged. Use the existing explicit Emscripten build, pinned headers, browser defines and floating-point flags. Compile firmware separately from normal app builds. Record the actual sources linked, license and attribution of every new dependency, including any embedded data. Preserve GPL-3.0-only distribution obligations for the combined runtime and existing MPL/MIT notices. Ship corresponding source, generated inputs, instructions and matching assets together. If a fork change becomes necessary, stop for Andy to publish it before changing a parent pin.

Baseline commands from the repository root; add the new bank comparison to the explicit comparison command and document any new generator before relying on it. Rebuild affected assets only. Confirm a repeat build from the same inputs gives the same artifacts.

```sh
# Explicit native work, with clean vendor pins and the documented toolchain
fnm exec --using=24 pnpm --filter @plaything/runtime wasm
sh apps/sound-lab/native/build-dry.sh   # only when dry references change
fnm exec --using=24 pnpm --filter @plaything/runtime compare

# Checked-in assets and application regression checks
fnm exec --using=24 pnpm --filter @plaything/runtime test
fnm exec --using=24 pnpm --filter sound-lab test
fnm exec --using=24 pnpm check
fnm exec --using=24 pnpm lint
fnm exec --using=24 pnpm build
# Also run Prettier on changed supported files.
git diff --check
```

Ask before starting a development or preview server. Keep browser smoke checks muted and proportional. Andy handles staging, commits, reversions and publishing.

## Completion checklist

- [x] **A — Reference:** original Raw determinism, gain measurements, 22 + 1 inventory and diagnostic PCM equivalence for the tested gestures.
- [x] **B — Data:** one prepared bank, stable identities and no regression to the first four dry recipes. Additional dry coverage for browser `INIT` and `SYN BRASS`; unimplemented voice features reject on load.
- [x] **C — First complete sound:** `TRAP PLUCK` and `WARM PAD` measured through the actual returns, limiter and browser output. Andy reports the comparison sounds good.
- [ ] **D — Factory bank:** all 22 factory patches plus `INIT` are selectable and match in scripted Dry and Full gestures, including releases. Andy’s listening pass is pending.
- [ ] **E — Editable engine:** native control and optional strip coverage recorded, including options absent from factory data.
- [ ] **F — Shared rack:** concurrent ANALOG parts, isolation, stereo, tail and replacement checks pass; mixed-engine dry path intact.
- [ ] **G — Delivery:** listening verdicts, cost, known differences, reproducible assets and notices recorded. Review what can be shared with the next engine; no automatic production migration.
