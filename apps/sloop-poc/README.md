# SLOOP 3 sound check

Click **Start audio** on localhost or HTTPS. Select a synth track, engine and preset. Use ‹ / › to browse the current engine and **Reset** to reload factory settings. Hold A/S/D/F/G/H/J/K or press the on-screen keys to audition a sound. On release, the note ends on the track where it started, even if you've selected another track. **Panic** cuts voices and effects.

The app uses tracks 1–7 for synths and reserves track 8 for the drum kit. The first three start on ANALOG / 808 BOOM, DIGITAL / RHODES and SAMPLE / LOFI FLUTE; the others start on ANALOG / INIT. Engine, preset and kit names are case-insensitive. The `engines`, `kits` and `pads` exports list the factory sounds and GM pads. Changing engines loads the engine's first preset; changing a preset or kit cuts voices on that track and loads the new sound settings. Track send overrides survive; use `window.sloop.track(1).set({ sends: { reverb: null } })` in the console to restore track 1’s reverb to its current sound default.

`synth.parameters` lists each control's key, label, integer bounds and any named choices. A factory LFO or envelope is marked **LFO** or **ENV**; moving its slider replaces it with a fixed value. Use the console to edit the modulation itself. SAMPLE's percussion set maps the keys to GM notes. Melodic audition uses velocity 100; kit pads use the selected velocity (1–127). Audition doesn't write any steps.

Open **Voice** to edit mode, voice count, glide, note priority and unison detune. The summary shows the effective allocation: one voice for Mono and Legato, a 2–8 voice stack for Unison, or a cap for Poly. The configured count is kept even when a mode doesn't use it in full. Changing mode or the effective unison stack size cuts sounding notes on that track. **Reset voice** restores just these settings from the current factory preset.

### Drum synth

Start on **808**, press **Kick**, then enable **Play on change**. Move **Pitch** or **Decay** and release the slider to hear the edited kick. For a filter sweep, set **Filter** to Low Pass and **Filter Target** to All, then lower **Cutoff**. **Bend Time** controls how quickly both pitch bend and the filter envelope fall. You can also play the selected pad manually at any time.

**Reset pad** restores only the selected pad. **Crush** and **Sample Hold** affect the whole kit. With both at zero, processing is off. Turn up Sample Hold alone and Crush reads **16 bit**: the engine quantizes each held value even when no bits are dropped.

Edits last until you change or reset the kit, or reload the page. The five sample kits play normally but have no synthesis controls. See the [drum API](../../docs/typescript-api.md#drums) for code examples and units.

### Monitoring

**Master** is linear gain (1× is unity). The monitor shows stereo peaks, active voices, integrated LUFS and audio render-budget usage. **Reset LUFS** resets the loudness measurement without interrupting audio.

The browser console exposes the running instance as `sloop`:

```js
const synth = sloop.track(1).instrument("synth");
synth.engine("analog", "Acid 303");
console.log(synth.engineName, synth.presetName, synth.parameters);
synth.noteOn(60);
synth.set("cutoff", 45); // changes the held note
synth.noteOff(60);

const drums = sloop.track(8).instrument("drums");
drums.kit("909");
console.log(drums.parameters, drums.pad(38).parameters);
drums.pad(38).set({ noiseDecay: 78, drive: 20 });
drums.hit(38, 90);
sloop.panic();
```

In TypeScript, import `Sloop` from `@plaything/sloop/sloop3` and call `await Sloop.create({ monitorCpu: true })` from a user gesture. The app disposes its instance when leaving the page. The [sequencer](../sloop-sequencer/README.md) uses the same temporary entry point. The package root still uses SLOOP 2.

The preview assets are built from SLOOP 3 (GPL-3.0-only). See the [firmware license](../../vendor/sloop3-fm1/LICENSE) and [sample credits](../../vendor/sloop3-fm1/assets/CREDITS-SAMPLES.txt) before distributing a build.
