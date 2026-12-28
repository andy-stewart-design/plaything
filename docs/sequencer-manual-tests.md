# SLOOP 3 sequencer · manual tests

Use the [sequencer app](../apps/sloop-sequencer/README.md), not the sound check. Start with **A1–A6** (about 10 minutes). The **B** tests isolate things that are easier to hear or see without the full demo playing.

**Before starting:** use a fresh browser profile or private window, or back up your scratchpad text first. Edits to the text save automatically. **Reset** replaces saved text with the demo, and reloading loses live grid edits. Start at low volume. Use stereo headphones for pan tests. **Escape** is Panic.

All step numbers in the instructions are **UI numbers**: step **01** is `step(0)` in code. Track numbers are 1–8 in both. **Run** means the button or Cmd/Ctrl+Enter in the editor. The scratchpad runs JavaScript against a fresh `Score` called `sloop`; don't paste imports or TypeScript declarations.

## A. First pass

### A1 · Opening the app, Play and Run

- [ ] Open the app with the demo text visible. Click **Play**, then **Stop**, without using Run.
- [ ] Click **Run**. Let it play for at least two loops. Press **Escape**, then **Play**, then **Stop**.

**Pass:** Play alone moves the playheads over an empty, silent grid. Run starts the demo at **116 BPM**. There are eight tracks; the first four are Acid 303, Rhodes, Reso Pluck and the 909 kit. Listen for missing parts, clicks or gaps at the loop boundary. Escape silences everything without erasing the grid. Play restarts at step 01.

### A2 · Edit one pitch without changing its chord

With the demo stopped, select **track 02, step 02**. The Rhodes chord contains three pitches, each with duration 2.

- [ ] In **Step → Notes**, select G3. Set **Duration (steps)** to `1.5`, **Nudge (steps)** to `0.1` and **Ratchet** to `×3`.
- [ ] Use **Change pitch** to move G3 to A3. Switch to another chord pitch, then back to A3.
- [ ] Click **Clear note** on A3. Use **Add chord note** to add G3 again.

**Pass:** A3 retains all three edits. The other two pitches still have duration 2, nudge 0 and one attack. Occupied destinations are unavailable. Clearing A3 leaves the other two notes. The new G3 starts with defaults. The cell still shows `+` for multiple pitches.

### A3 · Audition a pad vs. write a hit

- [ ] Click **track 04, step 05** in the drum summary. With playback stopped, click the **Snare** pad name several times.
- [ ] Shift-click the **Snare** lane at step 05, then use **Move hit → Rim**. Check the other lanes at that step.
- [ ] On the **Kick** lane, click empty step **02** once, then again. Expand **All pads** and collapse with **Fewer pads**.

**Pass:** The original step has Kick, Snare and Clap. Audition sounds without editing. Moving the snare preserves velocity **72**, leaves Kick and Clap alone and keeps three hits. Clicking the empty kick cell adds and auditions a hit; clicking again removes it. No stuck sounds or unexpected extra hits.

### A4 · A failed Run must not overwrite a good queue

Use the demo text. Change the BPM in the first line to `40`, **Run** from stopped, and select **Next bar**. Each 16-step bar now lasts six seconds. Prepare the next edit before the downbeat so you have time to submit both changes.

- [ ] Just after the playhead wraps to step 01, change `40` to `60` and Run. Look for **Queued**.
- [ ] Before the next wrap, change `60` to `600` and Run again. Leave the invalid text in place until the bar changes.
- [ ] After the change, correct `600` to `60` and **Stop**.

**Pass:** The first Run leaves the live tempo at 40 until the boundary. The second reports a range error without stopping playback or clearing **Queued**. At the downbeat, the valid **60 BPM** score takes over and Queued disappears. No double downbeat or restart. If the bar passed before the invalid Run, repeat the test.

### A5 · Supersede, cancel and promote a queue

For each row, start **stopped**, set the demo's first line to `sloop.set("bpm", 40)`, select **Next bar** and Run. Prepare `60` in the editor. Submit it near the beginning of a bar and check **Queued** before the next action.

|     | Before the downbeat                                            | Pass                                                                                                |
| --- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [ ] | Run `60`, then change to `80` and Run again with **Next bar**. | Tempo goes directly from 40 to 80 at the downbeat. The 60 BPM version never takes over.             |
| [ ] | Run `60`, then select **Immediate**, change to `80` and Run.   | Tempo becomes 80 immediately. Queued clears. It stays at 80 past the following downbeat.            |
| [ ] | Run `60`, then click **Stop**.                                 | Tempo becomes 60 and Queued clears. Playback stays stopped. Play starts the new score from step 01. |
| [ ] | Run `60`, then press **Escape**.                               | Same promotion as Stop, but voices and effect tails are silenced too.                               |

### A6 · Text persistence and reset

- [ ] Stop. Append `console.log("explicit run")` on a new line and Run. Check the output, then Stop. Add a note to an empty cell on track 05 using the grid. Reload the page.
- [ ] Verify the saved text, then use Cmd/Ctrl+Enter inside the editor. Stop and click the **Reset** icon. Cancel once. Only in your test profile, repeat and confirm.

**Pass:** Reload restores the text but doesn't print the message, start audio or populate the grid. The shortcut prints the message and plays the score; the grid-only note is gone. Cancel preserves the code and grid. Confirm restores the demo text and an empty, stopped grid without executing the demo.

## B. Focused checks

These tests can be run independently. **Stop** before each one. For tests that say **demo**, restore the original demo text in your test profile, Run it once and Stop. If the original text is already there, just Run and Stop to undo any grid edits. For code blocks, replace the entire editor contents and Run. Each Run replaces the whole score.

### B1 · Rest locks and a sustained note across a bar

```js
sloop.set("bpm", 60);
const track = sloop.track(1);
const synth = track.instrument("synth");
synth.engine("analog", "INIT");
track.set({ length: 8, division: "1/4", level: 50 });
synth.step(0).note(60, { duration: 6 });
synth.step(1).lock("pan", -64);
synth.step(4).lock("pan", 63);
```

- [ ] First listen through an eight-second loop. Shift-click **step 02** to inspect **Locks** without adding a note.
- [ ] Select **Next bar**. Comment out just the `.note(...)` line with `//`. Wait until the next step **01**, then Run while the note is sounding, before step **05**.

**Pass:** Initially the note starts centered, pans left for step 02, centers again and pans right for step 05. The two locks work on rests. On replacement, the note disappears from the grid at step **05**, but the sounding note still pans right and reaches its original release around step **07**. It must not retrigger on the next step 01. A short release tail is fine.

### B2 · Fill, ratchets, accent and swing

```js
sloop.set("bpm", 80);
const track = sloop.track(8);
const kit = track.instrument("drums");
kit.kit("909");
track.set({ length: 4, division: "1/4", level: 55 });
kit.step(1).hit(42, { velocity: 48, condition: "fill", ratchet: 3 });
```

- [ ] Turn **Fill** off, then on. Shift-click the hat on **step 02** and toggle **Accent**. Try **Condition → Not fill** and toggle Fill again.
- [ ] Set **Condition → Always**. Compare global **Swing** at 0 and 100. Then try 50 globally plus 50 in **Track → Swing**.

**Pass:** With the original condition, Fill off gives silence; Fill on gives **three** attacks per loop, not four. Accent emphasizes the first attack without rewriting velocity 48. Not fill reverses the gate. Swing delays the start of the roll and squeezes the three hits closer together. 50 + 50 should sound like 100. The grid position doesn't move.

### B3 · Loop phase and a live edit during a wait

```js
sloop.set("bpm", 60);
const track = sloop.track(1);
track.set({ length: 7, division: "1/16", level: 55 });
track.instrument("synth").step(0).note(60);
```

- [ ] Let the seven-step loop run. Other tracks still wrap every 16 steps. Change `55` to `45` in the editor. After an empty 16-step row wraps, Run with **Next bar**.
- [ ] While **Queued** is visible, mute track 01 using **M**. Watch both rows through the next downbeat.

**Pass:** Mute acts immediately. The incoming score restores the unmuted state and level 45. The seven-step playhead continues its own cycle, not a forced restart at every 16-step boundary. For a precise check, queue during the **first** bar after starting from stopped: when the other rows reach step 01 again, the short track reaches **step 03** (`16 % 7 = 2` in code).

### B4 · Hidden steps, locks and the last page

- [ ] **Demo:** on track 01 choose **Track → Length → 128 steps**. Page forward to **113–128**. Add a note on step **128**. Under **Locks**, select **Pan**, click **Add lock** and change **Lock value**.
- [ ] Shorten the track to 16 steps. Extend to 128 and revisit the last page. Shorten again, then **Clear track**. Cancel once, then confirm. Extend to 128 again.

**Pass:** Only the long track accepts edits on the last page. Shortening brings selection back into range. Re-extending restores both the hidden note and lock. Cancel preserves them; confirming Clear track removes both, including hidden data, without clearing other tracks.

### B5 · Reassignment and independent kits

- [ ] **Demo:** click track 01's name. In **Sound → Instrument**, choose **Drum kit**. Cancel, then repeat and confirm. Choose a kit other than 909.
- [ ] Add a hit to the new kit. Alternate between the track 01 and track 04 drum summaries. Audition the same pad on each. Convert track 01 back to a synth and edit a note.

**Pass:** Cancel preserves the original bass pattern. Confirmation clears only the converted slot. Kit names, lanes, audition and edits follow the selected track; track 04 keeps its 909 pattern. Converting back doesn't recover the old notes or reinterpret hits as pitches. No stale editor, error or unresponsive controls.

### B6 · Modulated preset and sends

- [ ] **Demo:** click track 02's name. Choose **Engine → Jacquard**, **Factory preset → Vowel Pad**. Inspect **Scan** and the track's sends. Click **Make static** for Scan and adjust its value. Set the track's reverb send to 0.
- [ ] Use **Sound → Reset sound** and inspect Scan and reverb. Then change the preset, convert track 02 to drums and change kits. Check reverb after each change.
- [ ] Convert back to synth, load **Vowel Pad**, and use the per-send reset for reverb.

**Pass:** Vowel Pad initially shows a Scan LFO with range **0 → 92**. Reset sound restores the LFO but keeps **reverb 0**. Reverb stays at 0 through preset, kit and kind changes. Resetting just reverb on Vowel Pad restores **40**. Notes survive preset changes, not kind conversion; other slots are unaffected.

### B6a · Send overrides in a fresh Run

```js
sloop.set("bpm", 40);
const track = sloop.track(2);
track.set("sends", { reverb: 40 });
const synth = track.instrument("synth");
synth.engine("jacquard", "Vowel Pad");
track.set({ sends: { delay: 20 } });
synth.step(0).note(60);
console.log(track.sendOverrides, track.get("sends"));
```

- [ ] Run the code from stopped. Check that the log includes both overrides, even though reverb equals the preset default, and that resolved sends are chorus 0, delay 20, reverb 40.
- [ ] In the grid set reverb to 0. Comment out the two send writes, choose **Next bar**, then Run early in a bar. Watch the track sends before and after the swap.

**Pass:** The fresh score logs an empty override map. Before the swap, the active track still shows reverb 0 and delay 20. At the downbeat, the track returns to reverb 40 and delay 0; neither the grid override nor the previous Run’s overrides carry over.

### B7 · Slide from a sounding note

- [ ] **Demo:** mute tracks 02–04. On track 01, choose **Sound → Analog → Mono Bass**. In **Track**, set **Length** to 4 and **Division** to `1/4`. Set the tempo to 60 BPM.
- [ ] Select **step 03**, set **Duration (steps)** to `0.25` and listen to the gap before step 04. Toggle **Slide** on step 03 and listen again. Then set step 03's **Condition** to **Fill** with the transport's Fill off.

**Pass:** Slide closes the gap and gives a short glide into step 04. When step 03 is skipped, step 04 still plays but should not glide from a note that never sounded. The playhead continues through the skipped step.

### B8 · Change the selected instrument at the downbeat

- [ ] **Demo:** set the first line to `sloop.set("bpm", 40)` and Run. Select track 01, step 01. Append `sloop.track(1).instrument("drums").kit("808")` to the editor. Choose **Next bar** and Run near the beginning of a bar.
- [ ] Watch the selected editor through the swap. After the swap, add a kick on the new track 01 and check the original kit on track 04.

**Pass:** The bass and its note editor stay active while Queued is visible. At the downbeat the bass row becomes an empty 808 kit, with pad controls instead of pitch and duration controls. The new hit goes to track 01 only. Playback continues without a stale-handle error. Unlike changing kind in the GUI, this explicit code assignment does not prompt for confirmation.

### B9 · Keyboard focus and emergency silence

- [ ] **Demo:** select a populated step. Put the caret in a scratchpad comment and type spaces and Delete. Try the same keys in a numeric field. With focus outside inputs and buttons, press Space twice.
- [ ] While playing, focus the scratchpad and press Escape. On a fresh reload, also try clicking **Panic** immediately after the first Run, if you can catch **Loading**.

**Pass:** Editing text or a field never deletes the selected grid event or toggles playback. Space outside controls toggles Play/Stop. Escape stops audio even with the editor focused. Panic during loading must not be followed by playback starting on its own.

## Reporting a failure

Send the **test ID**, browser/OS, scratchpad text or demo edits, **expected vs. actual**, and whether it repeats after reload. For a timing issue, include BPM, division, selected track and step, whether **Queued** was visible, and what you heard versus what the grid showed. A short screen recording with audio is especially useful for clicks, missing attacks and boundary changes.

For parameter ranges, presets and code examples, see the [SLOOP 3 TypeScript API](typescript-api.md).
