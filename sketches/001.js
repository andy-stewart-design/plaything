thing.set("bpm", 130);

const bassTrack = thing.track(1);
bassTrack.set({ level: 100, mute: false });
const bass = bassTrack.instrument("synth");

bass.engine("analog", "mono bass");
bass.voice.set({ mode: "legato", voices: 1, glide: 60 });
bass.step(0).note(36);
bass.step(2).note(36, { duration: 2 });
bass.step(3).note(43);
bass.step(6).note(46);
bass.step(8).note(41, { duration: 2 });
bass.step(11).note(39);
bass.step(14).note(43);

const leadTrack = thing.track(3);
leadTrack.set({ level: 85, mute: false, length: 16, division: "1/16" });
const lead = leadTrack.instrument("synth");
lead.engine("analog", "fat lead");
lead.voice.set({ mode: "mono", voices: 1, glide: 40 });
lead.step(0).note(72, { slide: true });
lead.step(2).note(60, { velocity: 70 });
lead.step(4).note(79);
lead.step(6).note(65, { slide: true, velocity: 70 });
lead.step(7).note(75);
lead.step(9).note(65, { slide: true, velocity: 70 });
lead.step(10).note(77);
lead.step(12).note(72);
lead.step(15).note(70, { slide: true });

const drumTrack = thing.track(4);
drumTrack.set({ level: 70, mute: false });
const drums = drumTrack.instrument("drums");
drums.kit("house");
drums.pad(42).set({ noiseDecay: 60, highPass: 110 });
drums.pad(46).set({ noiseDecay: 100, highPass: 90 });

function lane(note, steps, velocity = 100) {
  for (const i of steps) drums.step(i).hit(note, { velocity });
}

lane(36, [0, 4, 8, 12]);
lane(38, [4, 12], 72);
lane(39, [12]);
lane(42, [0, 2, 3, 6, 8, 10, 11, 14], 100);
lane(46, [2, 10], 42);

drums.step(2).hit(42, { velocity: 100, ratchet: 2 });
drums.step(14).hit(42, { velocity: 100, ratchet: 3 });
