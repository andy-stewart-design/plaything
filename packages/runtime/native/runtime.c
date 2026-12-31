/* SPDX-License-Identifier: GPL-3.0-only
 * One dry ANALOG part. Adapted from SLOOP 3 (74f5a83), engine/sound.c
 * and app/{presets,preset_data}.c. See ../README.md for the boundary.
 * Include the implementation for the private env_run, seg_k and mix32
 * helpers. Unused playback, mixer and FX paths are dead-stripped. */
#include "engine/sound.c"

extern const gb_engine gb_eng_va;
const gb_engine *const gb_engines[] = { [ENG_VA] = &gb_eng_va };
const int gb_nengines = 1;

enum { VOICES = 8 };
typedef struct {
    gb_track track;
    gb_voice voices[VOICES];
    uint32_t next_age;
} Analog;

static Analog part;
static float output[2 * GB_BLOCK];

/* Unsynced segments only. SLOOP prepares the next block after rendering. */
static float frames(const gb_patch *patch, int key)
{
    return gb_time_ms((float)gb_pv(patch->p, key)) * (0.001f * GB_SR);
}

static void prepare(gb_track *track)
{
    const gb_patch *patch = &track->patch;
    float attack = frames(patch, SP_ATK);
    track->att_inc = attack < 1.0f ? 1.0f : 1.0f / attack;
    track->dec_k = seg_k(frames(patch, SP_DEC));
    track->rel_k = seg_k(frames(patch, SP_REL));
    track->sus = (float)gb_pv(patch->p, SP_SUS) * (1.0f / 128.0f);
}

static void reset(Analog *a)
{
    memset(a, 0, sizeof *a);
    gb_patch *patch = &a->track.patch;
    gb_patch_default(patch, ENG_VA);
    /* snd_init ticks the default envelope before preset_apply. */
    prepare(&a->track);

    /* TRAP PLUCK, poly, default trim (0 dB), no sends or track strip. */
    const int engine[] = { 0, 8, 64, 0, 52, 35, 20, 64 };
    for (int i = 0; i < 8; ++i) gb_patch_set(patch, SP_E0 + i, engine[i]);
    gb_patch_set(patch, SP_ATK, 0);
    gb_patch_set(patch, SP_DEC, 80);
    gb_patch_set(patch, SP_SUS, 24);
    gb_patch_set(patch, SP_REL, 45);
    gb_patch_set(patch, SP_EFLT, 48);
    patch->gain = 2108.0f * 0.001f;
}

static void start(Analog *a, int note, int velocity)
{
    gb_voice *slot = NULL;
    for (int i = 0; i < VOICES; ++i) {
        gb_voice *v = &a->voices[i];
        if (v->state == V_FREE) {
            if (!slot) slot = v;
        } else if (v->note == note) {
            slot = v;
            break;
        }
    }
    if (!slot) return; /* No stealing in this first fixture. */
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

static void render_part(Analog *a, float *out)
{
    const gb_patch *patch = &a->track.patch;
    float trim = gb_db(0.5f * (float)gb_pv(patch->p, SP_TRIM));
    memset(out, 0, 2 * GB_BLOCK * sizeof *out);
    for (int i = 0; i < VOICES; ++i) {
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
        m.shape = 64.0f;
        gb_eng_va.render(v, patch, &m, samples);
        float gain = 0.70710678f * (v->pan_l * trim);
        for (int n = 0; n < GB_BLOCK; ++n) {
            float x = samples[n] * (envelope[n] * v->vel) * gain;
            out[2*n] += x;
            out[2*n+1] += x;
        }
        if (v->eg == EG_IDLE) v->state = V_FREE;
    }
    prepare(&a->track);
}

/* One keyboard owner; the JS bridge checks MIDI ranges. */
/* The reactor's _initialize runs once, not on each patch reset. */
__attribute__((constructor)) static void setup(void) { gb_tables_init(); }
void init(void) { reset(&part); }
void note_on(int note, int velocity) { start(&part, note, velocity); }
void note_off(int note)
{
    for (int i = 0; i < VOICES; ++i) {
        gb_voice *v = &part.voices[i];
        if (v->state == V_ON && v->note == note) {
            v->state = V_REL;
            v->eg = EG_REL;
        }
    }
}
void cutoff(int value) { gb_patch_set(&part.track.patch, SP_E4, value); }
float *render(void)
{
    render_part(&part, output);
    return output;
}
