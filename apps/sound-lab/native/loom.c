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
static uint8_t bypassed[4], requested_mix[4], mix_edited[4], empty_mix[2];
static uint8_t factory_type[2], factory_extra[2][4], factory_knob[2][3];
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
    for (int b = 0; b < 2; ++b) {
        empty_mix[b] = !ppar[TRACK][TP_SLOT[b][SL_EF]] && !requested_mix[b];
        factory_type[b] = ppar[TRACK][TP_SLOT[b][SL_EF]];
        for (int j = 0; j < 3; ++j) factory_knob[b][j] = ppar[TRACK][TP_SLOT[b][SL_K1 + j]];
        for (int j = 0; j < 4; ++j) factory_extra[b][j] = ppar[TRACK][TP_SLOT[b][SL_X1 + j]];
    }
    // Same setup block and return lag as the native reference.
    engine_render(pcm, BLOCK, 4096);
    ready = 1;
    return 1;
}

void tempo(int bpm)
{
    if (ready && bpm >= 40 && bpm <= 240) engine_tempo(bpm * 10);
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
    {"Voice", TP_VMODE, TP_PORTA, -1},
    {"Oscillator 2", TP_O2FINE, TP_O2WAVE, EG_KNIT},
    {"Modulation", TP_KSYNC, TP_KSUB, EG_KNIT},
    {"Engine", TP_KANALOG, TP_KANALOG, EG_KNIT},
    {"Operators", TP_ROPS, TP_RFB, EG_RAYON},
    {"Morph", TP_KSYNC, TP_KSUB, EG_TARTAN},
    {"Amplitude envelope", TP_A, TP_R, -1},
    {"Filter envelope", TP_FA, TP_FR, -1},
    {"Filter", TP_CUT, TP_FTYPE, -1}, {"Filter", TP_HPF, TP_HPF, -1},
    {"Track LFO", TP_LTYPE, TP_LX2, -1},
    {"Mod envelope 1", TP_ME(0, ME_TGT), TP_ME(0, ME_LOOP), -1},
    {"Mod envelope 2", TP_ME(1, ME_TGT), TP_ME(1, ME_LOOP), -1},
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
    if (pages[page].first == TP_VMODE && ppar[TRACK][TP_ENGINE] == EG_ACID) return -1;
    return param <= pages[page].last ? TRACK * NTP + param : -1;
}

// Pool-free track effects, in the firmware catalog's display order.
static const uint8_t insert_choices[] = {EF_OFF, EF_DRIVE, EF_RAT, EF_FOLD, EF_CRUSH,
    EF_RING, EF_TILT, EF_TAPE, EF_SAMPLER, EF_LOFI, EF_TREMOLO, EF_GATE,
    EF_PHASER, EF_UNIVIBE, EF_CHORUS, EF_JUNO, EF_AUTOWAH, EF_RUMBLE};
int control_slot_type(int b) { return b >= 0 && b < 2 ? TRACK * NTP + TP_SLOT[b][SL_EF] : -1; }
int control_insert_choice(int index)
{
    return index >= 0 && index < (int)sizeof insert_choices ? insert_choices[index] : -1;
}
const char *control_insert_name(int ef) { return ef >= 0 && ef < NEF ? nm_at(EF_N, ef) : NULL; }
static int effect(int b) { return ppar[mix_track(b)][TP_SLOT[b == 1][SL_EF]]; }
const char *control_fx_label(int b)
{
    int ef = effect(b);
    return ef > 0 && ef < NEF ? nm_at(EF_N, ef) : NULL;
}
int control_slot_param(int b, int knob)
{
    if (b < 0 || b >= 4 || knob < 0 || knob > 7) return -1;
    int base = mix_track(b) * NTP, q = b == 1, ef = effect(b);
    if (knob == 0) return base + mix_param(b);
    if (ef <= EF_OFF || ef >= NEF) return -1;
    // Mode changes can require a new pool allocation; do not expose them
    // until the editor can report refusals and replay accepted edits safely.
    if ((ef == EF_REVERB && knob == 4) || (ef == EF_PHASER && knob == 5)) return -1;
    const char *name = efx_knob_word(ef, ppar[mix_track(b)][TP_SLOT[q][SL_X1]], knob - 1);
    if (!name || txt0(name) == '-') return -1;
    return base + TP_SLOT[q][knob <= 3 ? SL_K1 + knob - 1 : SL_X1 + knob - 4];
}
int control_return_param(int b, int index)
{
    if (b < 2 || b > 3 || index < 0 || index > 2 || (index == 2 && b != 2)) return -1;
    return mix_track(b) * NTP + (index == 0 ? TP_FENV : index == 1 ? TP_CUT : TP_SEND2);
}
int control_bypass(int b) { return NALLTRK * NTP + b; }

static const tp_info_t *info(int id) { return tp_info_par(id % NTP, ppar[id / NTP]); }
// Mirror the firmware's two independent knobs: start owns the free bit,
// target owns the module and its knob. Keep holes in the native target list
// so an unavailable control never renumbers the ones after it.
static int routed(void)
{
    int type = ppar[TRACK][TP_LTYPE];
    return type == LT_WAVE || type == LT_DRIFT;
}
static int env_target(int p) { return p == TP_ME(0, ME_TGT) || p == TP_ME(1, ME_TGT); }
int control_value(int id)
{
    const uint8_t *par = ppar[id / NTP];
    int p = id % NTP;
    int b = mix_bypass(id / NTP, p);
    if (b >= 0) return requested_mix[b];
    if (p == TP_LDEST && routed()) return !!(par[p] & LD_FREE);
    if (p == TP_LX && routed()) {
        int mod, lx;
        for (int i = 0; i < NLFO_TARGET; i++)
            if (lfo_target_at(par, i, &mod, &lx) && mod == (par[TP_LDEST] & (LD_FREE - 1)) && lx == par[p])
                return i;
        return -1;
    }
    return par[p];
}
static int return_param(int id)
{
    int t = id / NTP, p = id % NTP;
    return (t == AUX_FX1 || t == AUX_FX2) &&
        (p == TP_FENV || p == TP_CUT || (t == AUX_FX1 && p == TP_SEND2));
}
int control_min(int id) { return return_param(id) ? 0 : info(id)->lo; }
int control_max(int id)
{
    int p = id % NTP;
    if (return_param(id)) return 127;
    if (p == TP_LTYPE) return LT_DRIFT; // No drum or metro triggers for pump.
    if (p == TP_LDEST && routed()) return 1;
    if (p == TP_LX && routed()) return NLFO_TARGET - 1;
    return info(id)->hi;
}
const char *control_name(int id) { return TXT(info(id)->name); }
// Generator only: use the firmware's labels, signed offsets and time units.
const char *control_text(int id, int value)
{
    static char num[48];
    char unit[16];
    tp_text_par(id % NTP, value, ppar[id / NTP], num, unit);
    if (*unit) {
        if (*unit != '%') strcat(num, " ");
        strcat(num, unit);
    }
    return num;
}
const char *control_choice(int id, int value)
{
    int p = id % NTP;
    if (p == TP_LDEST && routed()) return value ? "free" : "per note";
    if (p == TP_LX && routed()) {
        int mod, lx;
        const char *name = lfo_target_at(ppar[TRACK], value, &mod, &lx);
        // Tartan also has an engine knob called pan.
        return mod == LD_AMP && lx == 2 ? "voice pan" : name;
    }
    if (env_target(p)) {
        if (value && !menv_target_ok(ppar[TRACK][TP_ENGINE], value - 1)) return NULL;
        if (value && menv_target_par(value - 1) == TP_PAN) return "voice pan";
        return control_text(id, value);
    }
    if (p == TP_ME(0, ME_LOOP) || p == TP_ME(1, ME_LOOP)) return control_text(id, value);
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
    for (int q = 0; q < (track == TRACK ? 2 : 1); ++q) {
        int ef = ppar[track][TP_SLOT[q][SL_EF]];
        if ((ef == EF_REVERB && param == TP_SLOT[q][SL_X1]) ||
            (ef == EF_PHASER && param == TP_SLOT[q][SL_X2])) return;
    }
    if (track == TRACK && param == TP_VMODE && value != ppar[track][param]
        && ppar[track][TP_ENGINE] != EG_ACID) {
        // Release under the old mode so both poly voices and the mono stack
        // see their matching note-offs. Subsequent physical releases are harmless.
        for (int midi = 0; midi < MIDI_COUNT; midi++) note_off(midi);
    }
    if (track == TRACK && (param == TP_SLOT[0][SL_EF] || param == TP_SLOT[1][SL_EF])) {
        int q = param == TP_SLOT[1][SL_EF];
        if (value == ppar[track][param]) return;
        int need = value == EF_DELAY
            ? efx_delay_blocks(EFX[value].def[0], EFX[value].xdef[0], seq_tempo(&seq), 0, 0)
            : efx_need(value, EFX[value].xdef[0], 0);
        if (!engine_fits(track, q, need)) return;
        set_now(track, param, value);
        for (int j = 0; j < 3; ++j) set_now(track, TP_SLOT[q][SL_K1 + j], value == factory_type[q] ? factory_knob[q][j] : EFX[value].def[j]);
        for (int j = 0; j < 4; ++j) set_now(track, TP_SLOT[q][SL_X1 + j], value == factory_type[q] ? factory_extra[q][j] : EFX[value].xdef[j]);
        if (value != EF_OFF && empty_mix[q] && !mix_edited[q]) {
            requested_mix[q] = 127;
            empty_mix[q] = 0;
            if (!bypassed[q]) set_now(track, mix_param(q), 127);
        }
        return;
    }
    if (param == TP_LTYPE) {
        // A mode reuses five bytes with different meanings. The editor sends
        // any retained values after the mode, in the same worklet message.
        if (value == ppar[track][param]) return;
        set_now(track, param, value);
        for (int p = TP_LSPEED; p <= TP_LX2; p++)
            set_now(track, p, tp_info_par(p, ppar[track])->def);
        return;
    }
    if (param == TP_LDEST && routed())
        value = (ppar[track][param] & (LD_FREE - 1)) | (value ? LD_FREE : 0);
    if (param == TP_LX && routed()) {
        int mod, lx;
        if (!lfo_target_at(ppar[track], value, &mod, &lx)) return;
        set_now(track, TP_LDEST, mod | (ppar[track][TP_LDEST] & LD_FREE));
        value = lx;
    }
    if (env_target(param) && value && !menv_target_ok(ppar[track][TP_ENGINE], value - 1)) return;
    int b = mix_bypass(track, param);
    if (b >= 0) {
        requested_mix[b] = (uint8_t)value;
        mix_edited[b] = 1;
        if (bypassed[b]) return;
    }
    set_now(track, param, value);
}
