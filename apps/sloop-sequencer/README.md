# SLOOP 3 sequencer

Solid 2 demo using the temporary [SLOOP 3 API](../../packages/sloop/README.md#live-sloop-3-playback). Use localhost or HTTPS. The grid starts empty. **Run** evaluates the code and applies the resulting score; **Play** starts the current grid without evaluating code.

## Scratchpad

- **Run** (Cmd/Ctrl+Enter) evaluates the whole editor as trusted, synchronous JavaScript directly in the page. Each run gets a fresh detached `Score` bound to `sloop`. Use `console.log()` to inspect it; leave transport and audition calls out of the editor.
- **Next bar** (the default) queues the latest successful run at the next global 4/4 downbeat while playing. **Immediate** applies it now and cancels any queued score. Run while stopped applies and starts playback; Stop and Panic apply a waiting score without restarting. Evaluation errors leave the active and queued scores alone.
- The score replaces the whole composition: omitted events disappear and omitted send overrides revert to the incoming sound’s defaults, an empty editor produces a default empty score, and live grid edits last until the next replacement takes effect.
- The browser saves editor text under `plaything.scratchpad`, not the live grid. Reloading restores text without evaluating or rewriting it. If browser storage is unavailable, the editor warns you and still works in memory. For old code, use `sloop.set("bpm", value)` and `track.set(...)` instead of `bpm(...)` and `configure(...)`. Use `track.instrument()` to get the instrument or `track.instrument("drums")` to assign a kit slot. Replace ties with note durations. Unsupported legacy calls report migration guidance; sequenced arp and strum are deferred. See the [instrument API](../../docs/instrument-api.md).
- **Reset** asks before clearing the grid and queued score, silencing playback and restoring defaults and the demo text without running it.

## Grid and transport

- **Transport:** Play/Stop, tempo (40–240 BPM), global swing, Fill and Panic (Escape). Fill toggles the live `fill`/`notFill` condition; it persists across score replacements. Space toggles playback outside editing fields when not activating a button. The CPU display reports audio render-budget usage, not system CPU or confirmed dropouts.
- **Tracks:** Any of the eight slots can be a synth or kit. Click a track name to open **Sound** and choose its instrument, engine and preset, or kit. Changing instrument kind asks for confirmation and clears that slot's events and locks, including hidden steps.
- **Voice:** In **Sound**, expand **Voice** on a synth track to edit allocation, glide, note priority and detune. The summary shows the effective count and keeps the configured count even when the mode uses fewer voices. Changing mode or effective unison stack size cuts that track's sounding notes, not its pattern. **Reset voice** restores only the selected preset's voice settings.
- **Synths:** Click an empty cell to add a note or a populated cell to edit it. Shift-click selects without adding. A trailing `+` indicates multiple pitches. Use **Step** to select or add a pitch; right-click removes one displayed pitch, not the whole chord.
- **Drums:** Select a kit row's step to show its pads. Click a pad name to audition without writing a hit. Click a pad cell to toggle a hit, or Shift-click or right-click to select without toggling. **All pads** expands the lane list.
- **Step:** Edit one pitch or pad at a time: velocity, nudge, condition, ratchet and accent, plus duration and outgoing slide for synth notes. Duration and nudge are measured in local steps. **Delete** in the Step tab removes the selected event without removing locks. **Locks** act on the whole step, even on rests. See [ADR 013](../../docs/decisions/013-preserve-sounding-gestures.md) for what survives an edit or swap while sounding.
- **Track:** Set loop length (1–128), division, swing, mixer levels and sends. Edited sends persist across sound and kind changes. Reset a send individually to follow the current preset or kit default again. Each row has a level slider and mute. Page through steps in groups of 16. Shortening a loop hides later events and locks; **Clear track** asks before removing them all, including hidden steps.

## Verification

From the repository root (no server needed):

```sh
fnm exec --using=24 pnpm --filter sloop-sequencer exec node --test test/scratchpad.test.ts
fnm exec --using=24 pnpm --filter sloop-sequencer check
fnm exec --using=24 pnpm --filter sloop-sequencer lint
fnm exec --using=24 pnpm --filter sloop-sequencer build
```

The scratchpad tests cover the migrated example, fresh-score evaluation and logging, and migration errors. They don't exercise browser playback or storage.
