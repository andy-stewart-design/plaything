// SPDX-License-Identifier: GPL-3.0-only
// Sound Lab host for LOOM-8 052be23, adapted from docs/research/loom/probe.c.
#include "engine.c" // Native note callbacks and the stereo mix before output conversion.
#include "cuts.c"

// No hardware, second core, profiling clock or external input.
static void host_midi_out(uint32_t packet) { (void)packet; }
uint32_t plat_lock(void) { return 0; }
void plat_unlock(uint32_t flags) { (void)flags; }
uint32_t plat_ticks24(void) { return 0; }
uint32_t plat_cycles(void) { return 0; }
int plat_midi_in(uint32_t *packet, int *port) { (void)packet; (void)port; return 0; }
uint32_t plat_midi_in_t24(void) { return 0; }
uint32_t plat_midi_in_from(void) { return 0; }
void plat_midi_send(uint32_t packet, uint32_t to) { (void)packet; (void)to; }
void plat_bta_job_keep(int on) { (void)on; }
void plat_bta_job(void) {}
int plat_bta_job_pending(void) { return 0; }
int plat_bta_streams(void) { return 0; }
int plat_cpu2_busy(void) { return 0; }
int plat_cpu2_on(void) { return 0; }
int plat_cpu2_barred(void) { return 0; }
void plat_cpu2_sync(void) {}

enum { BLOCK = 256, QUANTUM = 128, TRACK = 1, MIDI_COUNT = 128 };
static int ready;
static uint32_t held[MIDI_COUNT];
static uint32_t next_tag = 1;
static int32_t pcm[BLOCK * 2];
static float stereo[QUANTUM * 2];

static int eligible(int id)
{
    switch (preset_eng(id)) {
    case EG_KNIT: case EG_RAYON: case EG_JACQUARD: case EG_BELLOWS:
    case EG_CANE: case EG_VOILE: case EG_ACID: case EG_LACE: case EG_TARTAN:
        return 1;
    default: return 0;
    }
}

// A preset owns its instance, including effect tails and all vendor state.
int init(int id)
{
    if (ready || id < 0 || id >= NPRESETS || !eligible(id)) return 0;
    project_defaults();
    proj.send_notes = 0;
    proj.metronome = SEQ_METRO_OFF;
    sound_default(proj.trk[0].par, EG_KNIT); // No kit allocation.
    uint8_t *p = proj.trk[TRACK].par;
    sound_default(p, preset_eng(id));
    preset_sound(p, id);
    for (int t = 0; t < NALLTRK; ++t) memcpy(proj_par[t], proj.trk[t].par, NTP);
    engine_lookahead(0);
    engine_init(&pats, proj_par);
    project_apply();
    // Same setup block and return lag as the native reference.
    engine_render(pcm, BLOCK, 4096);
    ready = 1;
    return 1;
}

void note_off(int midi)
{
    if (!ready || midi < 0 || midi >= MIDI_COUNT || !held[midi]) return;
    s_note_off(NULL, TRACK, held[midi]);
    held[midi] = 0;
}

void note_on(int midi, int velocity)
{
    if (!ready || midi < 0 || midi >= MIDI_COUNT || velocity < 0 || velocity > 127) return;
    if (velocity == 0) { note_off(midi); return; }
    // Never reuse a tag (release/steal tails can still reference it), or set
    // the vendor's reserved high bit. Replace the instance if exhausted.
    if (next_tag >= MS_REL_TAG) return;
    note_off(midi); // A same-pitch retrigger replaces the previous gate.
    held[midi] = next_tag++;
    s_note_on(NULL, TRACK, midi, velocity, 0, held[midi]);
}

const float *render(void)
{
    // LOOM's effects use the preceding 256-frame block. Serve that cadence
    // in two browser quanta without shortening the reverb's pre-delay.
    static int offset;
    if (ready && offset == 0) engine_render(pcm, BLOCK, 4096);
    for (int i = 0; i < QUANTUM; ++i) {
        stereo[2*i] = mix_l[offset+i];
        stereo[2*i+1] = mix_r[offset+i];
    }
    offset = (offset + QUANTUM) % BLOCK;
    return stereo;
}
