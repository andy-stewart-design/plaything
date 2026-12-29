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
static uint8_t bypassed[4], requested_mix[4];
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
    requested_mix[0] = ppar[TRACK][TP_CMIX];
    requested_mix[1] = ppar[TRACK][TP_S2MIX];
    requested_mix[2] = ppar[AUX_FX1][TP_CMIX];
    requested_mix[3] = ppar[AUX_FX2][TP_CMIX];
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

// IDs below NALLTRK*NTP address native parameters; bypasses retain the
// requested mix separately so editing a mix while bypassed is deterministic.
static int mix_track(int b) { return b < 2 ? TRACK : AUX_FX1 + b - 2; }
static int mix_param(int b) { return b == 1 ? TP_S2MIX : TP_CMIX; }
static int mix_bypass(int track, int param)
{
    for (int b = 0; b < 4; ++b)
        if (track == mix_track(b) && param == mix_param(b)) return b;
    return -1;
}
// The generator walks the same parameter pages as the instrument. Only
// offer engine-specific pages on engines that read those bytes.
static const struct { const char *group; int first, last, engine; } pages[] = {
    {"Engine", TP_E1, TP_E4, -1}, {"Engine", TP_X1, TP_X4, -1},
    {"Pitch", TP_OCT, TP_OCT, -1},
    {"Oscillator 2", TP_O2FINE, TP_O2WAVE, EG_KNIT},
    {"Modulation", TP_KSYNC, TP_KSUB, EG_KNIT},
    {"Engine", TP_KANALOG, TP_KANALOG, EG_KNIT},
    {"Operators", TP_ROPS, TP_RFB, EG_RAYON},
    {"Morph", TP_KSYNC, TP_KSUB, EG_TARTAN},
    {"Amplitude envelope", TP_A, TP_R, -1},
    {"Filter envelope", TP_FA, TP_FR, -1},
    {"Filter", TP_CUT, TP_FTYPE, -1}, {"Filter", TP_HPF, TP_HPF, -1},
    {"Mix", TP_VOLUME, TP_VOLUME, -1}, {"Mix", TP_LEVEL, TP_PAN, -1},
    {"Returns", TP_SEND1, TP_SEND2, -1}
};
const char *control_group(unsigned page)
{
    return page < sizeof pages / sizeof pages[0] ? pages[page].group : NULL;
}
int control_id(unsigned page, int offset)
{
    if (!control_group(page)) return -1;
    int engine = pages[page].engine;
    if (engine >= 0 && engine != ppar[TRACK][TP_ENGINE]) return -1;
    int param = pages[page].first + offset;
    return param <= pages[page].last ? TRACK * NTP + param : -1;
}

static int effect(int b) { return ppar[mix_track(b)][TP_SLOT[b == 1][SL_EF]]; }
const char *control_fx_label(int b)
{
    int ef = effect(b);
    return ef > 0 && ef < NEF ? nm_at(EF_N, ef) : NULL;
}
int control_slot_param(int b, int knob)
{
    int base = mix_track(b) * NTP;
    if (knob == 0) return base + mix_param(b);
    // A tempo division and a ring ratio don't use ordinary knob units.
    int kind = EFX[effect(b)].kind[knob - 1];
    if (kind == EK_DIV || kind == EK_RATIO) return -1;
    return base + TP_SLOT[b == 1][SL_K1 + knob - 1];
}
int control_bypass(int b) { return NALLTRK * NTP + b; }

static const tp_info_t *info(int id) { return tp_info_par(id % NTP, ppar[id / NTP]); }
int control_value(int id) { return ppar[id / NTP][id % NTP]; }
int control_min(int id) { return info(id)->lo; }
int control_max(int id) { return info(id)->hi; }
const char *control_name(int id) { return TXT(info(id)->name); }
const char *control_choice(int id, int value)
{
    const tp_info_t *i = info(id);
    return i->kind == PK_NAMES ? nm_at(i->names, value - i->lo) : NULL;
}

static void set_now(int track, int param, int value)
{
    ppar[track][param] = (uint8_t)value;
    apply_param(track, param, value);
}
void edit(int id, int value)
{
    if (!ready) return;
    if (id >= NALLTRK * NTP && id < NALLTRK * NTP + 4) {
        int b = id - NALLTRK * NTP;
        if (value < 0 || value > 1) return;
        bypassed[b] = (uint8_t)value;
        set_now(mix_track(b), mix_param(b), value ? 0 : requested_mix[b]);
        return;
    }
    int track = id / NTP, param = id % NTP;
    if (id < 0 || (track != TRACK && track != AUX_FX1 && track != AUX_FX2)) return;
    if (value < control_min(id) || value > control_max(id)) return;
    int b = mix_bypass(track, param);
    if (b >= 0) {
        requested_mix[b] = (uint8_t)value;
        if (bypassed[b]) return;
    }
    set_now(track, param, value);
}
