# The Plaything instrument

Plaything is a code-first musical instrument. Someone looking for a bass sound should be able to pick one and write a bassline. If they get curious about what makes it growl, they should be able to take that same sound apart, change how it moves and turn it into an instrument of their own.

**Standardise how you interact with a synthesizer, not how the synthesizer works.**

This is product direction. The [TypeScript reference](typescript-api.md) describes what works today. [Architecture decisions](architecture.md) record what we've committed to building and why. The sound check and sequencer are experiments, not specifications for the eventual product.

## A low floor and a high ceiling

There should be two equally good starting points: **I know the sound I want** and **I know how I want to make it**. Neither should close off the other.

Imagine browsing pads, hearing one you like and choosing it by name. You shouldn't need to know what a wavetable is. Today, you can start with the same sound by naming its engine in the sequencer scratchpad:

```js
const track = thing.track(1);
const pad = track.instrument("synth");
pad.engine("jacquard", "Vowel Pad");
pad.step(0).note([48, 55, 63], { duration: 16 });
```

You want the vowels to move more slowly. Inspect the patch before changing it:

```js
console.log(pad.get("scan"));
```

You find a description of the motion, not just the position of a knob at the instant you asked. You can narrow the sweep and stretch it over four bars:

```js
pad.set("scan", { type: "lfo", wave: "sine", range: [20, 75], bars: 4 });
```

The chord, the rest of the patch and the mix are still there. You can explore `pad.parameters`, edit the voice settings or put your favourite variation in an ordinary TypeScript function. There's no handoff from a beginner API to an expert one.

## Presets should teach you how a sound works

Browse by musical role, character or synthesis method. A bass made with FM and a bass made with detuned saws belong beside one another when you're writing a bassline. When you're designing a sound, the difference between those engines matters.

Today, `synth.preset(name)` searches the **current engine**. The goal is to be able to ask for a sound like `Reese` without selecting an engine first. The library needs to make ambiguous names explicit: even the [current catalog](typescript-api.md#sound-catalog) has more than one `Shimmer`.

A preset should be a starting point you can inspect, edit, reproduce and share. Imagine expanding a preset into editable TypeScript. It should still sound like the patch you picked, including its voice settings, modulation, processing and level. If it depends on a sample, wavetable or shared effect, that dependency should be visible. Expanding the sound shouldn't rewrite your notes or take over the mixer.

## What should transfer between engines?

- **The way you work.** Select a sound, inspect its controls, read and change values, play notes, sequence gestures and reset edits in familiar ways. A detached score and a live instrument should share the same editing vocabulary. Auditioning a note shouldn't write it into the score.
- **The meaning of a control.** Use the same name, units and direction for equivalent concepts. Two filters can both have `cutoff` without having the same response. Don't offer an amplitude envelope that has no effect just to complete a familiar set of knobs.
- **The way you discover differences.** Give a wavetable position, an organ drawbar and an FM operator meaningful names. Expose their ranges, choices and supported operations to TypeScript callers and editors. A musician shouldn't have to read firmware source to find out what can move.
- **The way you program change.** A fixed value, continuous motion and a temporary step lock serve different musical purposes. Make those distinctions predictable wherever they're supported, including effects. Today [signal assignments](typescript-api.md#modulation) are limited to five Jacquard controls; a common vocabulary doesn't mean every target accepts every operation.

### A useful test: how many voices?

A supersaw can stack seven oscillators **inside one note** and still play chords. Voice unison stacks **complete voices** on one pitch, consuming the shared voice budget. Both can make a sound thicker, but they answer different questions. Someone making a pad should be able to increase oscillator density without accidentally turning their chord into a monophonic line.

Keep these controls distinct. Preserve engine-specific phase, detuning, stereo placement and filter behaviour where they matter. Don't assume more copies will sound wider or louder; the [unison measurements](research/unison-gain.md) illustrate why.

## What changes when I choose another sound?

Imagine swapping a pad for an electric piano. The shimmer that gave the pad its character should leave with it. The compressor you put on the track should stay. The room heard by the drums shouldn't change at all.

That's the ownership model we want for effects:

| Owner       | Examples                                                                             | When loading a different preset                |
| ----------- | ------------------------------------------------------------------------------------ | ---------------------------------------------- |
| Sound       | Oscillators, envelopes, voice settings, organ rotary behaviour, a patch's own chorus | Load the new sound's settings                  |
| Track       | Pattern, level, pan, explicit send amounts, inserts you added to the track           | Keep the track's choices across preset changes |
| Composition | Shared delay timing, room reverb, master processing                                  | Leave the rest of the mix alone                |

An effect **algorithm** can be available everywhere without every track sharing one **instance**. A chorus saved with a sound and a chorus added to a track might use the same code but have different settings and lifetimes. Processing intrinsic to an engine, such as drive before its filter, can stay inside it.

[Track sends](instrument-api.md#track-send-overrides) already follow this principle. A sound suggests defaults. An explicit track value wins, even zero. `null` hands control back to the sound. A fresh scratchpad Run replaces the score, so removing an override from the code removes it from the mix. Preset-local effect chains and general-purpose track inserts are design goals, not current API features.

## Choosing what belongs in Plaything

Choose engines for the music they let people make, not for which firmware supplied them. A favourite preset is a reason to protect a sound. It isn't by itself a reason to maintain another engine. Conversely, a simple instrument can earn its place if it makes a useful technique especially immediate to play or program.

For each candidate, ask:

1. **What can we hear or play that we can't already get easily?** Compare the same phrase at matched loudness, dry and with the original processing. Listen to chords, velocity changes, overlapping notes and tails as well as isolated attacks.
2. **What can we do with it after loading a preset?** Try making a meaningful change, sequencing it and reusing it in another piece. Judge the editing experience separately from the quality of the factory bank.
3. **What would we lose by adapting it?** The [Jacquard experiment](research/jacquard-experiment.md) matched the raw oscillator exactly without matching every finished patch. Compare complete sounds before deciding which processing to share.
4. **Can it live alongside the other instruments?** Check voice use, stereo behaviour, memory and render time in an arrangement. Verify licensing, attribution and the source of patches, tables and samples.

[One playback system](decisions/010-extensible-synthesis-engines.md) gives us a common clock, allocator and mixer. It needn't force every engine through the same synthesis path. SLOOP 3 powers that system today. The LOOM-8 and PEAK checkouts are references for comparison, not additional production runtimes.

## Still open

- How do we identify a preset unambiguously and keep shared code reproducible as the library evolves?
- How much of a sound should expanding a preset spell out, and what can remain a named resource?
- Which engines and effects earn a place after listening? Where does shared processing preserve their character, and where do they need their own signal path?
- What stereo, routing and modulation capabilities do those choices actually require?

The next step is to listen to the original instruments side by side and record the differences that matter before settling the engine list or effects architecture.
