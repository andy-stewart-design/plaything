/* SPDX-License-Identifier: MPL-2.0
 * Adapted from LOOM-8 app/dsp/synth.c at fm1-loom 052be23 (Copyright (C) 2026 Charles Vestal).
 * tools/presets/rayon.py: factory rayon, dry unbussed voice. No project,
 * instruments with extra operators, track inserts, sends or master.
 */
#include "rayon_fm.h"
#include "loom_dsp.h"
#include <string.h>

void rayon_init(Rayon *r)
{
    memset(r, 0, sizeof *r);
    r->brightness = 58;
}

void rayon_brightness(Rayon *r, int value) { r->brightness = value; }

void rayon_off(Rayon *r, int note)
{
    for (int i = 0; i < RAYON_VOICES; ++i) {
        RayonVoice *v = &r->voices[i];
        if (v->stage != OFF && v->note == note) v->stage = RELEASE;
    }
}

/* Local eight-voice budget. Unlike LOOM's project allocator, replacement at
 * capacity is immediate. Repeated pitches normally overlap their release. */
static RayonVoice *allocate(Rayon *r)
{
    RayonVoice *oldest = r->voices;
    for (int i = 0; i < RAYON_VOICES; ++i) {
        RayonVoice *v = &r->voices[i];
        if (v->stage == OFF) return v;
        int released = v->stage == RELEASE;
        int prior = oldest->stage == RELEASE;
        if (released > prior || (released == prior && r->age - v->age > r->age - oldest->age))
            oldest = v;
    }
    return oldest;
}

void rayon_on(Rayon *r, int note, int velocity)
{
    rayon_off(r, note);
    RayonVoice *v = allocate(r);
    memset(v, 0, sizeof *v);
    rayon_fm_start(&v->fm);
    v->velocity = (float)velocity * UNIT;
    v->bright = -1.0f; /* The first chunk reads the knob directly, even after a same-block edit. */
    v->age = r->age++;
    v->stage = ATTACK;
    v->freq = frequency(note);
    v->note = note;

    /* LP12, resonance 0, neutral filter envelope. No pitch modulation or
     * cutoff edits on this fixture, so the coefficients stay fixed. */
    float oct = 110.0f * (8.64385619f / 127.0f) + 64.0f * UNIT * (float)(note - 60) * (1.0f / 12.0f);
    float g = filter_g(oct);
    v->a1 = 1.0f / (1.0f + g * (g + 2.0f));
    v->a2 = g * v->a1;
    v->a3 = g * v->a2;
    v->target_gain = voice_gain(v->velocity, 87);
}

/* Factory amplitude envelope (0, 94, 0, 70). Step every 16 frames, then
 * interpolate the amplitude and the smoothed channel gains over that span. */
static void subblock(RayonVoice *v, const float *x, float *out)
{
    envelope(&v->stage, &v->amp, 0, 94, 0, 70);
    float es = (v->amp - v->amp_cur) * (1.0f / 16.0f);
    float gs = (v->target_gain - v->gain) * (0.35f / 16.0f);
    for (int i = 0; i < 16; ++i) {
        float t2 = lowpass(x[i], &v->f0, &v->f1, v->a1, v->a2, v->a3);
        v->amp_cur += es;
        v->gain += gs;
        float y = t2 * v->amp_cur * v->gain;
        out[2*i] += y;
        out[2*i+1] += y;
    }
    v->f0 = fm_flush(v->f0);
    v->f1 = fm_flush(v->f1);
}

void rayon_render(Rayon *r, float *out)
{
    const float fall = fm_expf(-64.0f / (0.02f * fm_exp2f(62.0f * (7.64f / 127.0f)) * SR));
    for (int i = 0; i < RAYON_VOICES; ++i) {
        RayonVoice *v = &r->voices[i];
        if (v->stage == OFF) continue;
        float target = (float)r->brightness * UNIT;
        v->bright = v->bright < 0.0f ? target : glide(v->bright, target);
        rayon_fm_prepare(&v->fm, v->freq, v->velocity, v->bright, 0.0f, 0.0f,
                         70.0f * UNIT, fall, 30.0f * UNIT, 50.0f * UNIT);
        float x[64];
        rayon_fm_render(&v->fm, x);
        for (int j = 0; j < 64; j += 16) subblock(v, x + j, out + 2*j);
    }
}
