/* SPDX-License-Identifier: GPL-3.0-only
 * ANALOG parts and one optional native rack. Adapted from SLOOP 3 (74f5a83),
 * engine/sound.c and app/{presets,preset_data}.c. Include the implementation
 * for the native mixer and private envelope, glide and key-history helpers. */
#include "engine/sound.c"
#include "rayon.h"
#include "knit.h"
#include "va-bank.h"

extern const gb_engine gb_eng_va;
const gb_engine *const gb_engines[] = { [ENG_VA] = &gb_eng_va };
const int gb_nengines = 1;

enum { VOICES = GB_NVOICE, PARTS = 3, TRAP_PLUCK = 0, WARM_PAD, RAYON, DUSTY_PAD };
_Static_assert(GB_BLOCK == 64, "LOOM voices render one 64-frame chunk per interval");
typedef struct {
    double start;
    int frames;
    float bpm;
} Interval;

typedef struct {
    gb_track track;
    gb_voice voices[VOICES + GB_NTAIL];
    uint32_t next_age;
} Analog;

/* Timing comes from the host clock; don't allocate a rack to tick a Dry part. */
static float part_seg_frames(float beat, const float *q, int key)
{
    int value = gb_pv(q, key);
    if (gb_pv(q, SP_ESYNC))
        return (beat > 1.0f ? beat : 22050.0f) * (float)ESYNC_U[value * 25 >> 7] * (1.0f / 96.0f);
    return gb_time_ms((float)value) * (0.001f * GB_SR);
}

/* Mirror tracks_tick for one private track; Full uses snd_mix's tick. */
static void prepare(gb_track *k, float beat)
{
    const float *q = k->patch.p;
    float na = part_seg_frames(beat, q, SP_ATK);
    k->att_inc = na < 1.0f ? 1.0f : 1.0f / na;
    k->dec_k = seg_k(part_seg_frames(beat, q, SP_DEC));
    k->rel_k = seg_k(part_seg_frames(beat, q, SP_REL));
    k->sus = (float)gb_pv(q, SP_SUS) * (1.0f / 128.0f);
    int sy = gb_pv(q, SP_LSYNC);
    float turns = sy && beat > 1.0f ? (float)GB_BLOCK / (beat * (float)LSYNC_P[sy] * (1.0f / 24.0f))
                                     : gb_lfo_hz((float)gb_pv(q, SP_LRATE)) * (float)GB_BLOCK * GB_ISR;
    uint32_t old = k->lfo_ph;
    k->lfo_ph += (uint32_t)(turns * 4294967296.0f);
    if (k->lfo_ph < old) { uint32_t r = k->lfo_ph * 1664525u + 1013904223u; r ^= r >> 15; k->lfo_rnd = (float)(int32_t)(r * 0x2C1B3C6Du) * (1.0f / 2147483648.0f); }
    float ph = (float)k->lfo_ph * (1.0f / 4294967296.0f), l;
    switch (gb_pv(q, SP_LWAVE)) {
    case 1: l = ph < 0.5f ? 4.0f * ph - 1.0f : 3.0f - 4.0f * ph; break;
    case 2: l = 2.0f * ph - 1.0f; break;
    case 3: l = ph < 0.5f ? 1.0f : -1.0f; break;
    case 4: l = k->lfo_rnd; break;
    default: l = gb_sin_turn(ph); break;
    }
    if (gb_pv(q, SP_LPOL)) l = 0.5f * (l + 1.0f);
    if (k->lfo_fade < 1.0f) {
        int f = gb_pv(q, SP_LFADE);
        k->lfo_fade = f ? gb_minf(1.0f, k->lfo_fade + (float)GB_BLOCK / (gb_time_ms((float)f) * 0.001f * GB_SR)) : 1.0f;
    }
    k->lfo = l * k->lfo_fade;
}

/* Prepare a track on load; DSP tables are initialized once, separately. */
static void preset(gb_track *track, const sloop_va_bank_entry *entry)
{
    gb_patch *patch = &track->patch;
    gb_patch_default(patch, ENG_VA);
    /* snd_init ticks the default envelope and LFO before preset_apply. */
    prepare(track, 0.0f);
    patch->engine = entry->patch_header[0];
    patch->poly = entry->patch_header[1];
    patch->unison = entry->patch_header[2];
    patch->protect = entry->patch_header[3];
    memcpy(&patch->gain, &entry->gain_bits, sizeof patch->gain);
    memcpy(patch->p, entry->param_bits, sizeof patch->p);
    if (entry->id == 194) { track->lfo_ph = 0; track->lfo = track->lfo_rnd = track->bend = 0.0f; track->lfo_fade = 1.0f; }
}

__attribute__((constructor)) static void setup(void)
{
    gb_tables_init();
}

/* Native track limit, not the firmware's global voice-pressure heuristic.
 * Continue the displaced voice in a bounded fade slot. */
static void steal(Analog *a, gb_voice *v)
{
    gb_voice *tail = &a->voices[VOICES];
    for (int i = VOICES; i < VOICES + GB_NTAIL; ++i) {
        gb_voice *candidate = &a->voices[i];
        if (candidate->state == V_FREE) { tail = candidate; break; }
        if (candidate->kill < tail->kill) tail = candidate;
    }
    *tail = *v;
    tail->state = V_KILL;
    tail->kill = GB_KILL_FRAMES;
    v->state = V_FREE;
}

/* Single-owner adaptation of sound.c's mono/poly live-key allocator. */
static void play_voice(Analog *a, gb_track *k, gb_voice *v, int note, float vel, int retrig, int glide, int uni, float fine, float stack_gain, int nv)
{
    int fresh = v->state == V_FREE;
    float from = fresh ? k->last_pitch : v->pitch;
    if (retrig || fresh || v->state != V_ON) {
        if (fresh) {
            memset(v, 0, sizeof *v);
            v->seed = mix32((a->next_age + 1u) * 0x9E3779B9u ^ (uint32_t)note * 0x85EBCA6Bu) | 1u;
            v->pitch = -1.0f;
        }
        v->state = V_ON; v->note = note; v->eng = k->patch.engine;
        v->age = a->next_age++; v->vel = vel; v->penv = 1.0f; v->eg = EG_ATT;
        v->pitch_tgt = (float)note; v->uni = uni; v->fine = fine; v->stack_gain = stack_gain;
        v->pan_l = v->pan_r = (k->patch.gain > 0.0f ? k->patch.gain : 1.0f) * stack_gain;
        if (fresh) v->level = 1.0f;
        v->others = 0;
        for (int i = 0; i < VOICES; i++) if (&a->voices[i] != v && a->voices[i].state == V_ON) v->others = 1;
        gb_eng_va.start(v, &k->patch, fresh);
    } else {
        v->note = note; v->pitch_tgt = (float)note;
        if (vel > v->vel && nv == 1) v->vel = vel;
    }
    glide_to(k, v, from, glide);
}
/* Per-part equivalent of sound.c's mono_play (the keyboard is the sole owner). */
static void part_mono_play(Analog *a, gb_track *k, int note, float vel, int retrig, int glide)
{
    const gb_patch *p = &k->patch;
    int nv = uni_voices(p);
    for (int i = 0; i < VOICES; i++) {
        gb_voice *v = &a->voices[i];
        if (v->state != V_FREE && v->state != V_KILL && (v->uni >= nv || v->eng != p->engine)) steal(a, v);
    }
    float stack_gain = nv > 1 ? 1.0f / gb_sqrtf((float)nv) : 1.0f;
    float det = (float)gb_pv(p->p, SP_DETUNE) * (56.0f / 889.0f / 4096.0f) * 17.312340f;
    for (int u = 0; u < nv; u++) {
        int kk = 2 * u - (nv - 1);
        if (nv > 1 && nv < 8) kk = kk * 7 / (nv - 1);
        float fine = nv > 1 ? (float)kk * det : 0.0f;
        gb_voice *v = NULL;
        for (int i = 0; i < VOICES; i++)
            if ((a->voices[i].state == V_ON || a->voices[i].state == V_REL) && a->voices[i].uni == u) { v = &a->voices[i]; break; }
        if (v && retrig && gb_eng_va.ownenv == 2) { steal(a, v); v = NULL; }
        int fresh = !v;
        if (!v) {
            for (int i = 0; i < VOICES; i++) if (a->voices[i].state == V_FREE) { v = &a->voices[i]; break; }
            if (!v) { v = &a->voices[0]; steal(a, v); }
        }
        play_voice(a, k, v, note, vel, retrig, glide, u, fine, stack_gain, nv);
        if (fresh && u && nv > 1 && gb_eng_va.spread) gb_eng_va.spread(v, mix32(v->seed * 0x2545F491u));
    }
    k->mono_cur = (int16_t)note;
    k->last_pitch = (float)note;
}
static void start(Analog *a, gb_track *k, int note, int velocity)
{
    int sounding = 0;
    for (int i = 0; i < VOICES; i++) if (a->voices[i].state == V_ON) sounding = 1;
    if (!sounding) {
        if (!gb_pv(k->patch.p, SP_LTRIG)) k->lfo_ph = (uint32_t)gb_pv(k->patch.p, SP_LPHASE) << 25;
        k->lfo_fade = gb_pv(k->patch.p, SP_LFADE) ? 0.0f : 1.0f;
    }
    float vel = (float)velocity / 127.0f;
    int mode = gb_vmode(k->patch.p);
    if (mode != VM_POLY) {
        int was = k->mono_cur >= 0 && sounding;
        for (int i = 0; i < k->mono_n; i++) if (k->mono_note[i] == note) { mono_drop(k, i); break; }
        if (k->mono_n == GB_MONO_HELD) mono_drop(k, 0);
        int n = k->mono_n++;
        k->mono_note[n] = note; k->mono_own[n] = 0; k->mono_vel[n] = vel;
        int b = mono_pick(k);
        if (was && k->mono_note[b] == k->mono_cur && b != k->mono_n - 1) return;
        int gl = gb_pv(k->patch.p, SP_GLIDE) != 0 || k->slide;
        part_mono_play(a, k, k->mono_note[b], k->mono_vel[b], mode == VM_MONO ? 1 : !was, mode == VM_MONO ? gl : was && gl);
        return;
    }
    k->mono_n = 0; k->mono_cur = -1;
    gb_voice *slot = NULL;
    for (int i = 0; i < VOICES; i++) {
        gb_voice *v = &a->voices[i];
        if ((v->state == V_ON || v->state == V_REL) && v->note == note && v->eng == k->patch.engine) {
            if (!slot && !gb_eng_va.ownenv) slot = v; else steal(a, v);
        }
    }
    if (!slot) {
        int limit = gb_clampi(k->patch.poly, 1, VOICES);
        for (;;) {
            int count = 0;
            gb_voice *old = NULL;
            uint32_t oldest = 0;
            for (int i = 0; i < VOICES; i++) {
                gb_voice *v = &a->voices[i];
                if (v->state == V_FREE) continue;
                count++;
                uint32_t age = a->next_age - v->age + (v->state == V_REL ? 0x40000000u : 0u);
                if (!old || age > oldest) { old = v; oldest = age; }
            }
            if (count < limit || !old) break;
            steal(a, old);
        }
        for (int i = 0; i < VOICES; i++) if (a->voices[i].state == V_FREE) { slot = &a->voices[i]; break; }
    }
    play_voice(a, k, slot, note, vel, 1, gb_pv(k->patch.p, SP_GLIDE) != 0, 0, 0.0f, 1.0f, 1);
    k->last_pitch = (float)note;
}

static void analog_render(Analog *a, gb_track *track, const Interval *interval, float *out, gb_bus *bus)
{
    const gb_patch *patch = &track->patch;
    float trim = gb_db(0.5f * (float)gb_pv(patch->p, SP_TRIM));
    if (bus) { bus->live = 0; memset(bus->pk, 0, sizeof bus->pk); }
    for (int i = 0; i < VOICES + GB_NTAIL; ++i) {
        gb_voice *v = &a->voices[i];
        if (v->state == V_FREE) continue;
        float peak = 0.0f;
        int first = bus && !(bus->live & 1);
        float envelope[GB_BLOCK], samples[GB_BLOCK];
        gb_mod m = {0};
        if (v->pitch != v->pitch_tgt) {
            float d = v->pitch_tgt - v->pitch;
            v->pitch = gb_absf(d) <= v->gstep || v->gstep <= 0.0f ? v->pitch_tgt : v->pitch + (d > 0.0f ? v->gstep : -v->gstep);
        }
        float penv = v->penv;
        v->penv = gb_flush(penv * 0.9653f);
        m.env0 = v->env;
        env_run(v, track, envelope);
        m.env1 = v->env;
        if (v->eg == EG_DEC && v->env < 1e-6f && m.env0 < 1e-6f && track->sus <= 0.0f) {
            v->level = 0.0f;
            if (v->state == V_KILL) {
                v->kill = (int16_t)(v->kill > GB_BLOCK ? v->kill - GB_BLOCK : 0);
                if (!v->kill) v->state = V_FREE;
            }
            continue;
        }
        m.pitch = v->pitch + v->fine + track->bend + 0.1875f * (track->lfo * (float)gb_pv(patch->p, SP_LPIT) + penv * (float)gb_pv(patch->p, SP_EPIT));
        m.dt = gb_minf(gb_note_hz(m.pitch) * GB_ISR, 0.45f);
        float depth = (float)gb_pv(patch->p, SP_EFLT) + (v->vel > 110.0f / 127.0f ? 24.0f : 0.0f);
        float lf = track->lfo * (float)gb_pv(patch->p, SP_LFLT);
        m.cut0 = lf + m.env0 * depth;
        m.cut = lf + m.env1 * depth;
        m.lfo = track->lfo;
        m.shape = 64.0f + m.lfo * (float)gb_pv(patch->p, SP_LSHP) + m.env1 * (float)gb_pv(patch->p, SP_ESHP);
        float velocity = v->vel;
        int la = gb_pv(patch->p, SP_LAMP);
        if (la) velocity *= 1.0f - (gb_pv(patch->p, SP_LPOL) ? m.lfo : 0.5f * (m.lfo + 1.0f)) * (float)la * (1.0f / 127.0f);
        gb_eng_va.render(v, patch, &m, samples);
        float gain = 0.70710678f * (v->pan_l * trim);
        float fade = (float)v->kill * (1.0f / GB_KILL_FRAMES);
        for (int n = 0; n < GB_BLOCK; ++n) {
            float x = samples[n] * (envelope[n] * velocity);
            if (v->state == V_KILL) {
                x *= fade;
                fade = gb_maxf(0.0f, fade - 1.0f / GB_KILL_FRAMES);
            }
            { float ax = gb_absf(x); if (ax > peak) peak = ax; }
            if (bus) {
                if (first) bus->l[0][n] = bus->r[0][n] = x * gain;
                else { bus->l[0][n] += x * gain; bus->r[0][n] += x * gain; }
            } else { out[2*n] += x * gain; out[2*n+1] += x * gain; }
        }
        peak *= v->stack_gain;
        v->level = peak;
        if (bus) { bus->live |= 1; bus->pk[0] += peak; }
        if (v->state == V_KILL) {
            v->kill -= GB_BLOCK;
            if (v->kill <= 0) v->state = V_FREE;
        }
        if (v->eg == EG_IDLE) v->state = V_FREE;
    }
    if (!bus) prepare(track, interval->bpm > 0.0f ? (60.0f * GB_SR) / interval->bpm : 0.0f);
}

/* Private host ABI. Parts never share allocation, noise or modulation state.
 * The JS bridge validates event addresses, MIDI values and generations. */
typedef struct {
    int engine;
    union { Analog analog; Rayon rayon; Knit knit; };
} Part;
enum { EMPTY, ANALOG, ENGINE_RAYON, ENGINE_KNIT };
static Part parts[PARTS];
static gb_sound rack;
static gb_bus full_bus;
#ifdef FULL_DIAGNOSTIC
static float full_taps[4 * GB_BLOCK];
float *full_diagnostic_taps(void) { return full_taps; }
#endif
static int16_t full_fx[GB_FX_MEM], full_punch[GB_PUNCH_MEM];
static int32_t full_out[2 * GB_BLOCK];
static float full_float[2 * GB_BLOCK];
static int full_active, full_initialized, full_capture_voice_bus;
static float taps[PARTS][2 * GB_BLOCK], mix[2 * GB_BLOCK];

/* Voice allocation supports poly and mono, without unison. */
static int supported(const sloop_va_bank_entry *entry, const gb_patch *patch)
{
    return entry->patch_header[0] == ENG_VA && entry->patch_header[1] >= 1 && entry->patch_header[1] <= 8 &&
        entry->patch_header[2] == 1 &&
        (gb_vmode(patch->p) == VM_POLY || gb_vmode(patch->p) == VM_MONO);
}

int load_analog(int part, int bank_id)
{
    if (part < 0 || part >= PARTS || (part == 0 && full_initialized)) return 0;
    const sloop_va_bank_entry *entry = NULL;
    for (size_t i = 0; i < SLOOP_VA_BANK_COUNT; ++i)
        if (sloop_va_bank[i].id == bank_id) { entry = &sloop_va_bank[i]; break; }
    if (!entry) return 0;
    gb_track track = {0};
    track.mono_cur = -1; track.last_pitch = -1.0f; track.lfo_fade = 1.0f;
    preset(&track, entry);
    if (!supported(entry, &track.patch)) return 0;
    Part *p = &parts[part];
    if (part == 0) full_active = 0;
    memset(p, 0, sizeof *p);
    p->engine = ANALOG;
    p->analog.track = track;
    return 1;
}

int load(int part, int id)
{
    if (part < 0 || part >= PARTS || id < -1 || id > DUSTY_PAD || (part == 0 && full_initialized)) return 0;
    /* The legacy recipe IDs are host aliases, not indices into the bank. */
    if (id == TRAP_PLUCK) return load_analog(part, 10);
    if (id == WARM_PAD) return load_analog(part, 13);
    Part *p = &parts[part];
    if (part == 0) full_active = 0;
    memset(p, 0, sizeof *p);
    if (id == DUSTY_PAD) { p->engine = ENGINE_KNIT; knit_init(&p->knit); }
    else if (id == RAYON) { p->engine = ENGINE_RAYON; rayon_init(&p->rayon); }
    return 1;
}
void note_on(int part, int note, int velocity)
{
    Part *p = &parts[part];
    if (p->engine == ENGINE_KNIT) knit_on(&p->knit, note, velocity);
    else if (p->engine == ENGINE_RAYON) rayon_on(&p->rayon, note, velocity);
    else if (p->engine == ANALOG) start(&p->analog, part == 0 && full_active ? &rack.trk[0] : &p->analog.track, note, velocity);
}
void note_off(int part, int note)
{
    Part *p = &parts[part];
    if (p->engine == ENGINE_KNIT) {
        knit_off(&p->knit, note);
        return;
    }
    if (p->engine == ENGINE_RAYON) {
        rayon_off(&p->rayon, note);
        return;
    }
    if (p->engine != ANALOG) return;
    gb_track *k = part == 0 && full_active ? &rack.trk[0] : &p->analog.track;
    if (k->mono_n || k->mono_cur >= 0) {
        int i = 0;
        while (i < k->mono_n && k->mono_note[i] != note) i++;
        if (i < k->mono_n) {
            mono_drop(k, i);
            if (note == k->mono_cur) {
                int b = mono_pick(k);
                if (b >= 0) {
                    part_mono_play(&p->analog, k, k->mono_note[b], k->mono_vel[b], 0, gb_pv(k->patch.p, SP_GLIDE) != 0);
                } else {
                    for (int j = 0; j < VOICES; j++) {
                        gb_voice *v = &p->analog.voices[j];
                        if (v->state == V_ON) {
                            v->state = V_REL; v->eg = EG_REL;
                            if (gb_eng_va.release && k->patch.engine == v->eng) gb_eng_va.release(v, &k->patch);
                        }
                    }
                    k->mono_cur = -1;
                }
            }
        }
    }
    for (int i = 0; i < VOICES; ++i) {
        gb_voice *v = &p->analog.voices[i];
        if (v->state == V_ON && v->note == note && !(k->mono_cur == note && k->mono_n)) {
            v->state = V_REL;
            v->eg = EG_REL;
            if (gb_eng_va.release && k->patch.engine == v->eng) gb_eng_va.release(v, &k->patch);
        }
    }
}
/* Direct native control ABI; topology changes retire only this owner's sound. */
int analog_voice(int part, int mode, int voices, int glide, int glide_mode, int priority, int detune)
{
    if ((unsigned)part >= PARTS || parts[part].engine != ANALOG ||
        (unsigned)mode > VM_UNISON || voices < 1 || voices > GB_NVOICE ||
        (unsigned)glide > 127 || (unsigned)glide_mode > 1 ||
        (unsigned)priority > PR_HIGH || (unsigned)detune > 127) return 0;
    Analog *a = &parts[part].analog;
    gb_track *t = part == 0 && full_active ? &rack.trk[0] : &a->track;
    gb_patch *p = &t->patch;
    if (mode != gb_vmode(p->p) ||
        (mode == VM_UNISON && gb_unison_count(voices) != gb_unison_count(p->poly))) {
        for (int i = 0; i < VOICES + GB_NTAIL; ++i) a->voices[i].state = V_FREE;
        t->fx_tail = 0; t->last_pitch = -1.0f;
        memset(t->dist_st, 0, sizeof t->dist_st);
        memset(t->filt_st, 0, sizeof t->filt_st);
        t->mono_n = 0; t->mono_cur = -1;
        memset(t->mono_note, 0, sizeof t->mono_note);
        memset(t->mono_own, 0, sizeof t->mono_own);
        memset(t->mono_vel, 0, sizeof t->mono_vel);
        t->slide = 0;
    }
    gb_patch_set(p, SP_VOICE, mode); p->poly = (uint8_t)voices;
    gb_patch_set(p, SP_GLIDE, glide); gb_patch_set(p, SP_GLMODE, glide_mode);
    gb_patch_set(p, SP_PRIO, priority); gb_patch_set(p, SP_DETUNE, detune);
    return 1;
}
static const gb_pd *analog_range(int id)
{
    if (id < SP_E0 || (id > SP_ESYNC && id < SP_FTYPE) || id > SP_SLDEPTH) return NULL;
    return id <= SP_E7 ? &gb_eng_va.ed[id] : &gb_sp[id];
}
int analog_param_min(int id) { const gb_pd *d = analog_range(id); return d ? d->min : -32768; }
int analog_param_max(int id) { const gb_pd *d = analog_range(id); return d ? d->max : -32768; }
int analog_param(int part, int id, int value)
{
    const gb_pd *d = analog_range(id);
    if ((unsigned)part >= PARTS || parts[part].engine != ANALOG || !d || value < d->min || value > d->max) return 0;
    gb_track *t = part == 0 && full_active ? &rack.trk[0] : &parts[part].analog.track;
    gb_patch_set(&t->patch, id, value);
    return 1;
}
void cutoff(int part, int value)
{
    if (parts[part].engine == ANALOG)
        gb_patch_set(part == 0 && full_active ? &rack.trk[0].patch : &parts[part].analog.track.patch, SP_E4, value);
}
void brightness(int part, int value)
{
    if (parts[part].engine == ENGINE_RAYON) rayon_brightness(&parts[part].rayon, value);
}
void width(int part, int value)
{
    if (parts[part].engine == ENGINE_KNIT) knit_width(&parts[part].knit, value);
}
float *tap(int part) { return taps[part]; }
float *render(double frame, float bpm)
{
    const Interval interval = {frame, GB_BLOCK, bpm};
    memset(mix, 0, sizeof mix);
    for (int i = 0; i < PARTS; ++i) {
        memset(taps[i], 0, sizeof taps[i]);
        Part *p = &parts[i];
        if (p->engine == EMPTY) continue;
        if (p->engine == ENGINE_KNIT) knit_render(&p->knit, taps[i]);
        else if (p->engine == ENGINE_RAYON) rayon_render(&p->rayon, taps[i]);
        else analog_render(&p->analog, &p->analog.track, &interval, taps[i], NULL);
        /* Fixed headroom, independent of the other part's activity. */
        for (int n = 0; n < 2 * GB_BLOCK; ++n) mix[n] += 0.25f * taps[i][n];
    }
    return mix;
}

/* Full owns slot zero's existing allocator, with the native rack owning its track. */
int full_init(int bank_id)
{
    if (full_initialized) return 0;
    if (!load_analog(0, bank_id)) return 0;
    const sloop_va_bank_entry *entry = NULL;
    for (size_t i = 0; i < SLOOP_VA_BANK_COUNT; ++i)
        if (sloop_va_bank[i].id == bank_id) { entry = &sloop_va_bank[i]; break; }
    memset(full_fx, 0, sizeof full_fx);
    memset(full_punch, 0, sizeof full_punch);
    memset(&full_bus, 0, sizeof full_bus);
    gb_blocks = 0;
    snd_init(&rack, full_fx, full_punch);
    rack.beat = GB_SR * 0.5f; rack.grid = -1.0f;
    sm_jump(&rack.master, 0.5f); rack.mix_gain = 2.0f;
    snd_mix(&rack, &full_bus, NULL, full_out);
    rack.trk[0].patch = parts[0].analog.track.patch;
    gb_smooth *sends[] = { &rack.trk[0].send_cho, &rack.trk[0].send_dly, &rack.trk[0].send_rev };
    for (int i = 0; i < 3; ++i) {
        float value; memcpy(&value, &entry->send_bits[i], sizeof value);
        if (entry->jump_sends) sm_jump(sends[i], value); else sm_set(sends[i], value);
    }
    if (bank_id == 194) {
        rack.trk[0].lfo_ph = 0;
        rack.trk[0].lfo = rack.trk[0].lfo_rnd = rack.trk[0].bend = 0.0f;
        rack.trk[0].lfo_fade = 1.0f;
    }
    full_initialized = full_active = 1;
    return 1;
}
/* Opt in only after successful initialization; reuse the Dry tap storage. */
float *full_voice_bus(void)
{
    if (!full_initialized) return NULL;
    full_capture_voice_bus = 1;
    return taps[0];
}
float *full_render(double frame, float bpm)
{
    const Interval interval = { frame, GB_BLOCK, bpm };
    if (!full_active) {
        if (full_capture_voice_bus) memset(taps[0], 0, sizeof taps[0]);
#ifdef FULL_DIAGNOSTIC
        memset(full_taps, 0, sizeof full_taps);
#endif
        memset(full_float, 0, sizeof full_float); return full_float;
    }
    if (bpm > 0.0f) rack.beat = (60.0f * GB_SR) / bpm;
    analog_render(&parts[0].analog, &rack.trk[0], &interval, NULL, &full_bus);
    if (full_capture_voice_bus) {
        for (int n = 0; n < GB_BLOCK; ++n) {
            taps[0][2*n] = (full_bus.live & 1) ? full_bus.l[0][n] : 0.0f;
            taps[0][2*n+1] = (full_bus.live & 1) ? full_bus.r[0][n] : 0.0f;
        }
    }
#ifdef FULL_DIAGNOSTIC
    memset(full_taps, 0, sizeof full_taps);
    int live = full_bus.live & 1;
    if (live) {
        memcpy(full_taps, full_bus.l[0], sizeof full_bus.l[0]);
        memcpy(full_taps + GB_BLOCK, full_bus.r[0], sizeof full_bus.r[0]);
    }
    int run = live || rack.trk[0].fx_tail || tfx_busy(&rack, 0);
#endif
    snd_mix(&rack, &full_bus, NULL, full_out);
#ifdef FULL_DIAGNOSTIC
    if (run) {
        memcpy(full_taps + 2 * GB_BLOCK, full_bus.l[0], sizeof full_bus.l[0]);
        memcpy(full_taps + 3 * GB_BLOCK, full_bus.r[0], sizeof full_bus.r[0]);
    }
#endif
    for (int n = 0; n < 2 * GB_BLOCK; ++n) full_float[n] = (float)full_out[n] / 8388608.0f;
    return full_float;
}
float full_limiter(void) { return rack.lim_gain; }

int full_mix(float level, float pan)
{
    if (!full_active || !(level >= 0.0f && level <= 1.0f && pan >= -1.0f && pan <= 1.0f)) return 0;
    sm_set(&rack.trk[0].level, level);
    sm_set(&rack.trk[0].pan, (pan + 1.0f) * 0.5f);
    return 1;
}
int full_filter(float value)
{
    if (!full_active || !(value >= -1.0f && value <= 1.0f)) return 0;
    sm_set(&rack.trk[0].filt, value);
    return 1;
}
int full_sends(int chorus, int delay, int reverb)
{
    if (!full_active || chorus < 0 || chorus > 127 || delay < 0 || delay > 127 || reverb < 0 || reverb > 127) return 0;
    sm_set(&rack.trk[0].send_cho, (float)chorus * (1.0f / 127.0f));
    sm_set(&rack.trk[0].send_dly, (float)delay * (1.0f / 127.0f));
    sm_set(&rack.trk[0].send_rev, (float)reverb * (1.0f / 127.0f));
    return 1;
}
/* Panic retires this instance permanently; the host must cold-restart it. */
void full_panic(void)
{
    if (!full_active) return;
    snd_panic(&rack);
    memset(&parts[0].analog.voices, 0, sizeof parts[0].analog.voices);
    memset(&full_bus, 0, sizeof full_bus);
    memset(full_out, 0, sizeof full_out);
    memset(full_float, 0, sizeof full_float);
    full_active = 0;
}
