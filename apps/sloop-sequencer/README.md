# SLOOP sequencer

Solid 2 demo for [@plaything/sloop](../../packages/sloop/README.md). Use localhost
or HTTPS. Press **Play** to hear the demo. The first edit or playback gesture
starts Web Audio. Edits live in memory until you reload or reset the demo.

## Controls

- **Transport:** Play/Stop, tempo (40–240 BPM), and Panic (Escape). Space
  toggles play when the page, rather than a control, has keyboard focus.
- **Code:** Run the whole JavaScript scratchpad with Run or Cmd/Ctrl+Enter.
  Each run gets a fresh, empty `sloop` score. Use `console.log()` to inspect
  it. Omitted notes disappear, an empty editor clears the pattern, and grid
  edits last only until the next score takes effect. Errors leave playback
  and any queued score alone.
- **Next bar** queues the latest successful run for the next global 4/4 bar.
  **Immediate** applies it now. Run while stopped applies and starts playback;
  stop or Panic applies a waiting score without playing it. Keep transport
  calls like `sloop.play()` out of the editor.
- Use trusted, synchronous JavaScript only: it runs directly in the page.
  Saved text stays in this browser and never runs automatically. Reloading
  starts with the built-in demo on the grid; Reset also restores its code.
- **CPU:** The transport shows combined audio render load, not system CPU.
  Average and peak update about four times per second. An ≈ marks a peak
  measured over ~50 ms rather than a single audio block. Overruns count
  blocks over budget since audio started, not confirmed dropouts.
- **Synths:** Click an empty cell to add a note, or an existing one to edit.
  Right-click to clear. In Step, use + for a chord of up to four notes. A
  trailing + in the grid means a chord; a dash means a tie. Ties extend the
  preceding group, not individual pitches.
- **Drums:** Click a pad name to audition it. Click a cell to toggle one
  hit. Right-click or Shift-click to select it without toggling. Expand
  the pad list for all 16 lanes. The bars above the pads summarize each step.
- **Step:** Edit pitch, velocity, ratchets, articulation and parameter locks.
  Delete clears the selected synth step or individual drum hit. Drum locks
  apply to the entire step, not one lane.
- **Sound:** Click a track name to select an engine and preset, shape the
  sound or switch drum kits.
- **Track:** Set loop length, division, swing and pan, or clear a pattern.
  Use the arrows below the grid for lengths over 16. Shortening a loop
  preserves hidden steps. Each row has a level slider and **M** for mute.

On narrow screens, scroll the grid horizontally to reach later steps and
the mixer. Track names stay in place.

## Code

- `src/demo.ts` defines the initial score, used before audio starts and on reset.
- `src/session.ts` connects the firmware API to Solid, with separate signals for
  edits and transport. Playback timing stays in the firmware.
- `src/App.tsx` owns selection and navigation. Components and their CSS Modules
  are in `src/components/`.

From the repo root, run `pnpm --filter sloop-sequencer check`,
`pnpm --filter sloop-sequencer lint` and `pnpm --filter sloop-sequencer build`.
