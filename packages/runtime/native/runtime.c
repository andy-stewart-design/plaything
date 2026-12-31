/* SPDX-License-Identifier: GPL-3.0-only
 * Dry ANALOG parts. Adapted from SLOOP 3 (74f5a83), engine/sound.c and
 * app/{presets,preset_data}.c. Include the implementation for the private
 * env_run, seg_k and mix32 helpers. Unused mixer/FX paths are dead-stripped. */
#include "engine/sound.c"
#include "rayon.h"
#include "knit.h"

extern const gb_engine gb_eng_va;
const gb_engine *const gb_engines[] = { [ENG_VA] = &gb_eng_va };
const int gb_nengines = 1;

enum { VOICES = 8, PARTS = 3, TRAP_PLUCK = 0, WARM_PAD, RAYON, DUSTY_PAD };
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

/* The two dry fixtures use unsynced envelopes and a free-rate sine LFO.
 * Like tracks_tick, prepare the cached values for the NEXT block. */
static float frames(const gb_patch *patch, int key)
{
    return gb_time_ms((float)gb_pv(patch->p, key)) * (0.001f * GB_SR);
}

static void prepare(gb_track *track, int count)
{
    const gb_patch *patch = &track->patch;
    float attack = frames(patch, SP_ATK);
    track->att_inc = attack < 1.0f ? 1.0f : 1.0f / attack;
    track->dec_k = seg_k(frames(patch, SP_DEC));
    track->rel_k = seg_k(frames(patch, SP_REL));
    track->sus = (float)gb_pv(patch->p, SP_SUS) * (1.0f / 128.0f);
    float turns = gb_lfo_hz((float)gb_pv(patch->p, SP_LRATE)) * (float)count * GB_ISR;
    track->lfo_ph += (uint32_t)(turns * 4294967296.0f);
    track->lfo = gb_sin_turn((float)track->lfo_ph * (1.0f / 4294967296.0f));
}

/* Prepared once. Neither note starts nor patch replacement builds tables. */
static gb_track presets[2];
static void preset(gb_track *track, const int engine[8], const int env[4], int depth, int gain)
{
    gb_patch *patch = &track->patch;
    gb_patch_default(patch, ENG_VA);
    /* snd_init ticks the default envelope and LFO before preset_apply. */
    prepare(track, GB_BLOCK);
    for (int i = 0; i < 8; ++i) gb_patch_set(patch, SP_E0 + i, engine[i]);
    for (int i = 0; i < 4; ++i) gb_patch_set(patch, SP_ATK + i, env[i]);
    gb_patch_set(patch, SP_EFLT, depth);
    patch->gain = (float)gain * 0.001f;
}

__attribute__((constructor)) static void setup(void)
{
    gb_tables_init();
    preset(&presets[TRAP_PLUCK], (int[]){0, 8, 64, 0, 52, 35, 20, 64},
           (int[]){0, 80, 24, 45}, 48, 2108);
    preset(&presets[WARM_PAD], (int[]){4, 12, 64, 6, 52, 8, 0, 32},
           (int[]){75, 90, 115, 90}, 0, 562);
    gb_patch_set(&presets[WARM_PAD].patch, SP_LRATE, 30);
    gb_patch_set(&presets[WARM_PAD].patch, SP_LSHP, 20);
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

static void start(Analog *a, int note, int velocity)
{
    gb_voice *slot = NULL, *oldest = NULL;
    int sounding = 0;
    for (int i = 0; i < VOICES; ++i) {
        gb_voice *v = &a->voices[i];
        if (v->state == V_FREE) {
            if (!slot) slot = v;
            continue;
        }
        if (v->state == V_ON) sounding = 1;
        if (v->note == note) slot = v;
        if (!oldest || (v->state == V_REL && oldest->state != V_REL) ||
            (v->state == oldest->state && a->next_age - v->age > a->next_age - oldest->age))
            oldest = v;
    }
    /* Phrase restart resets the phase, not the already prepared value. */
    if (!sounding) a->track.lfo_ph = 0;
    if (!slot) {
        slot = oldest;
        steal(a, slot);
    }
    int fresh = slot->state == V_FREE;
    if (fresh) {
        memset(slot, 0, sizeof *slot);
        slot->seed = mix32((a->next_age + 1u) * 0x9E3779B9u ^ (uint32_t)note * 0x85EBCA6Bu) | 1u;
    }
    slot->age = a->next_age++;
    slot->state = V_ON;
    slot->note = note;
    slot->pitch = (float)note;
    slot->vel = (float)velocity / 127.0f;
    slot->eg = EG_ATT;
    slot->pan_l = slot->pan_r = a->track.patch.gain;
    gb_eng_va.start(slot, &a->track.patch, fresh);
}

static void analog_render(Analog *a, const Interval *interval, float *out)
{
    const gb_patch *patch = &a->track.patch;
    float trim = gb_db(0.5f * (float)gb_pv(patch->p, SP_TRIM));
    for (int i = 0; i < VOICES + GB_NTAIL; ++i) {
        gb_voice *v = &a->voices[i];
        if (v->state == V_FREE) continue;
        float envelope[GB_BLOCK], samples[GB_BLOCK];
        gb_mod m = {0};
        m.env0 = v->env;
        env_run(v, &a->track, envelope);
        m.env1 = v->env;
        m.pitch = v->pitch;
        m.dt = gb_minf(gb_note_hz(m.pitch) * GB_ISR, 0.45f);
        float depth = (float)gb_pv(patch->p, SP_EFLT) + (v->vel > 110.0f / 127.0f ? 24.0f : 0.0f);
        m.cut0 = m.env0 * depth;
        m.cut = m.env1 * depth;
        m.lfo = a->track.lfo;
        m.shape = 64.0f + m.lfo * (float)gb_pv(patch->p, SP_LSHP);
        gb_eng_va.render(v, patch, &m, samples);
        float gain = 0.70710678f * (v->pan_l * trim);
        float fade = (float)v->kill * (1.0f / GB_KILL_FRAMES);
        for (int n = 0; n < GB_BLOCK; ++n) {
            float x = samples[n] * (envelope[n] * v->vel);
            if (v->state == V_KILL) {
                x *= fade;
                fade = gb_maxf(0.0f, fade - 1.0f / GB_KILL_FRAMES);
            }
            out[2*n] += x * gain;
            out[2*n+1] += x * gain;
        }
        if (v->state == V_KILL) {
            v->kill -= GB_BLOCK;
            if (v->kill <= 0) v->state = V_FREE;
        }
        if (v->eg == EG_IDLE) v->state = V_FREE;
    }
    prepare(&a->track, interval->frames);
}

/* Private host ABI. Parts never share allocation, noise or modulation state.
 * The JS bridge validates event addresses, MIDI values and generations. */
typedef struct {
    int preset;
    union { Analog analog; Rayon rayon; Knit knit; };
} Part;
static Part parts[PARTS];
static float taps[PARTS][2 * GB_BLOCK], mix[2 * GB_BLOCK];

int load(int part, int id)
{
    if (part < 0 || part >= PARTS || id < -1 || id > DUSTY_PAD) return 0;
    Part *p = &parts[part];
    memset(p, 0, sizeof *p);
    p->preset = id;
    if (id == DUSTY_PAD) knit_init(&p->knit);
    else if (id == RAYON) rayon_init(&p->rayon);
    else if (id >= 0) p->analog.track = presets[id];
    return 1;
}
void note_on(int part, int note, int velocity)
{
    Part *p = &parts[part];
    if (p->preset == DUSTY_PAD) knit_on(&p->knit, note, velocity);
    else if (p->preset == RAYON) rayon_on(&p->rayon, note, velocity);
    else start(&p->analog, note, velocity);
}
void note_off(int part, int note)
{
    Part *p = &parts[part];
    if (p->preset == DUSTY_PAD) {
        knit_off(&p->knit, note);
        return;
    }
    if (p->preset == RAYON) {
        rayon_off(&p->rayon, note);
        return;
    }
    for (int i = 0; i < VOICES; ++i) {
        gb_voice *v = &p->analog.voices[i];
        if (v->state == V_ON && v->note == note) {
            v->state = V_REL;
            v->eg = EG_REL;
        }
    }
}
void cutoff(int part, int value)
{
    if (parts[part].preset == TRAP_PLUCK || parts[part].preset == WARM_PAD)
        gb_patch_set(&parts[part].analog.track.patch, SP_E4, value);
}
void brightness(int part, int value)
{
    if (parts[part].preset == RAYON) rayon_brightness(&parts[part].rayon, value);
}
void width(int part, int value)
{
    if (parts[part].preset == DUSTY_PAD) knit_width(&parts[part].knit, value);
}
float *tap(int part) { return taps[part]; }
float *render(double frame, float bpm)
{
    const Interval interval = {frame, GB_BLOCK, bpm};
    memset(mix, 0, sizeof mix);
    for (int i = 0; i < PARTS; ++i) {
        memset(taps[i], 0, sizeof taps[i]);
        Part *p = &parts[i];
        if (p->preset < 0) continue;
        if (p->preset == DUSTY_PAD) knit_render(&p->knit, taps[i]);
        else if (p->preset == RAYON) rayon_render(&p->rayon, taps[i]);
        else analog_render(&p->analog, &interval, taps[i]);
        /* Fixed headroom, independent of the other part's activity. */
        for (int n = 0; n < 2 * GB_BLOCK; ++n) mix[n] += 0.25f * taps[i][n];
    }
    return mix;
}
