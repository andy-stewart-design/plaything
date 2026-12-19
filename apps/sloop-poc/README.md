# SLOOP sound check

Click **Start audio** on localhost or HTTPS. Select a track, engine and preset. Use ‹ / › to browse the current engine and **Reset** to reload its factory settings. Hold A/S/D/F/G/H/J/K to audition a sound, or use the browser console:

```js
const synth = sloop.track(1);
synth.engine("analog");
synth.preset("Acid 303");
console.log(synth.engineName, synth.presetName, synth.parameters);
synth.set("cutoff", 90);
synth.set("resonance", 50);
synth.set("attack", 10);
synth.set("release", 80);
synth.noteOn(60);
synth.set("cutoff", 45); // changes the held note
synth.get("cutoff"); // 45
synth.noteOff(60);
sloop.drums.hit(36, 100);
sloop.drums.hit(38, 90, "909");
sloop.panic();
```

In TypeScript, import `Sloop` from `@plaything/sloop` and call `await Sloop.create()` from a user gesture. Use `await sloop.dispose()` when finished.

Tracks start on ANALOG / 808 BOOM, DIGITAL / RHODES and SAMPLE / LOFI FLUTE. Engine and preset names are case-insensitive. You can also pass zero-based indices. Changing engines loads its first preset; picking a preset replaces edits on that track only. The package exports `engines` with the preset names for each engine.

`synth.parameters` lists the current control names, raw integer ranges and available options. The controls update when changing engines or modes. The browser demo uses factory sounds only, not uploaded samples or user FM6 banks. The SAMPLE engine's percussion set maps the keys to drum notes.

The preview fixes melodic velocity at 100. The 16 drum pads take MIDI note numbers, velocity 1–127 and an optional kit: 808, 909, Trap or Techno.

The preview assets are built from SLOOP (GPL-3.0-only). See [upstream licensing and third-party notices](https://github.com/isod89/sloop-fm1/blob/main/LICENSING.md) before distributing a build.
