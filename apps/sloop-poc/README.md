# SLOOP sound check

On localhost or HTTPS, click **Start audio**. Try the pads, hold A/S/D/F/G/H/J/K, or use the browser console:

```js
const synth = sloop.track(1);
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

Each analog track has independent cutoff, resonance, attack and release. Values are raw SLOOP integers from 0 to 127, not Hz or milliseconds. The controls follow the selected track and reflect console changes.

Tracks 1–3 use the default analog engine, with its cutoff opened. The preview fixes melodic velocity at 100. The 16 drum pads take MIDI note numbers, velocity 1–127 and an optional kit: 808, 909, Trap or Techno.

The preview assets are built from SLOOP (GPL-3.0-only). See [upstream licensing and third-party notices](https://github.com/isod89/sloop-fm1/blob/main/LICENSING.md) before distributing a build.
