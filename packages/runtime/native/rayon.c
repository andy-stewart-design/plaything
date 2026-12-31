/* SPDX-License-Identifier: MPL-2.0
 * Adapted from LOOM-8 app/dsp/synth.c at fm1-loom 052be23 (Copyright (C) 2026 Charles Vestal).
 * tools/presets/rayon.py: factory rayon, dry unbussed voice. No project,
 * instruments with extra operators, track inserts, sends or master.
 */
#include "rayon_fm.h"
#include <string.h>

#define SR 44100.0f
#define UNIT (1.0f / 127.0f)
enum { OFF, ATTACK, DECAY, SUSTAIN, RELEASE };

static float coefficient(int value)
{
    float seconds = 0.001f * fm_exp2f((float)value * UNIT * 13.2877124f);
    return fm_expf(-6.9f * 16.0f / (seconds * SR));
}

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
    v->freq = fm_minf(18000.0f, 440.0f * fm_exp2f((float)(note - 69) * (1.0f / 12.0f)));
    v->note = note;

    /* LP12, resonance 0, neutral filter envelope. No pitch modulation or
     * cutoff edits on this fixture, so the coefficients stay fixed. */
    float oct = 110.0f * (8.64385619f / 127.0f) + 64.0f * UNIT * (float)(note - 60) * (1.0f / 12.0f);
    float hz = fm_clampf(50.0f * fm_exp2f(oct), 50.0f, 20000.0f);
    float g = fm_tanf(FM_PI * fm_minf(hz, 0.45f * SR) * (1.0f / SR));
    v->a1 = 1.0f / (1.0f + g * (g + 2.0f));
    v->a2 = g * v->a1;
    v->a3 = g * v->a2;
    float volume = 87.0f * UNIT;
    float vg = (0.25f + 0.75f * v->velocity * v->velocity) * (volume * volume * (100.0f / 127.0f));
    v->target_gain = 0.70710678f * vg;
}

/* Factory amplitude envelope (0, 94, 0, 70). Step every 16 frames, then
 * interpolate the amplitude and the smoothed channel gains over that span. */
static void subblock(RayonVoice *v, const float *x, float *out)
{
    switch (v->stage) {
    case ATTACK:
        v->amp += 16.0f / (0.001f * SR);
        if (v->amp >= 1.0f) { v->amp = 1.0f; v->stage = DECAY; }
        break;
    case DECAY:
        v->amp *= coefficient(94);
        if (v->amp <= 0.0001f) { v->amp = 0.0f; v->stage = SUSTAIN; }
        break;
    case RELEASE:
        v->amp *= coefficient(70);
        if (v->amp < 0.0001f) { v->amp = 0.0f; v->stage = OFF; }
        break;
    }
    float es = (v->amp - v->amp_cur) * (1.0f / 16.0f);
    float gs = (v->target_gain - v->gain) * (0.35f / 16.0f);
    for (int i = 0; i < 16; ++i) {
        float t3 = x[i] - v->f1;
        float t1 = v->a1 * v->f0 + v->a2 * t3;
        float t2 = v->f1 + v->a2 * v->f0 + v->a3 * t3;
        v->f0 = 2.0f * t1 - v->f0;
        v->f1 = 2.0f * t2 - v->f1;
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
        float d = target - v->bright;
        v->bright = v->bright < 0.0f || fm_fabsf(d) < 0.002f ? target : v->bright + d * 0.13f;
        rayon_fm_prepare(&v->fm, v->freq, v->velocity, v->bright, 0.0f, 0.0f,
                         70.0f * UNIT, fall, 30.0f * UNIT, 50.0f * UNIT);
        float x[64];
        rayon_fm_render(&v->fm, x);
        for (int j = 0; j < 64; j += 16) subblock(v, x + j, out + 2*j);
    }
}
