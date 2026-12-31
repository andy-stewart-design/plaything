/* SPDX-License-Identifier: MPL-2.0
 * Common dry voice math from LOOM-8 app/dsp/synth.c (052be23).
 * Copyright (C) 2026 Charles Vestal. State belongs to the calling voice.
 */
#ifndef PLAYTHING_LOOM_DSP_H
#define PLAYTHING_LOOM_DSP_H
#include "fastmath.h"

#define SR 44100.0f
#define UNIT (1.0f / 127.0f)
enum { OFF, ATTACK, DECAY, SUSTAIN, RELEASE };

static inline float glide(float from, float to)
{
    float d = to - from;
    return fm_fabsf(d) < 0.002f ? to : from + d * 0.13f;
}

static inline float frequency(int note)
{
    return fm_minf(18000.0f, 440.0f * fm_exp2f((float)(note - 69) * (1.0f / 12.0f)));
}

/* Unbussed, centered, track level 100 and no resonance compensation. */
static inline float voice_gain(float velocity, int volume)
{
    float vol = (float)volume * UNIT;
    float vg = (0.25f + 0.75f * velocity * velocity) * (vol * vol * (100.0f / 127.0f));
    return 0.70710678f * vg;
}

static inline float seconds(int value)
{
    return value == 0 ? 0.001f : 0.001f * fm_exp2f((float)value * UNIT * 13.2877124f);
}

static inline float coefficient(int value)
{
    return fm_expf(-6.9f * 16.0f / (seconds(value) * SR));
}

/* One native 16-frame step; the caller ramps from the preceding level. */
static inline void envelope(int *stage, float *amp, int a, int d, int s, int r)
{
    float sustain = (float)s * UNIT;
    switch (*stage) {
    case ATTACK:
        *amp += 16.0f / (seconds(a) * SR);
        if (*amp >= 1.0f) { *amp = 1.0f; *stage = DECAY; }
        break;
    case DECAY:
        *amp = sustain + (*amp - sustain) * coefficient(d);
        if (*amp <= sustain + 0.0001f) { *amp = sustain; *stage = SUSTAIN; }
        break;
    case RELEASE:
        *amp *= coefficient(r);
        if (*amp < 0.0001f) { *amp = 0.0f; *stage = OFF; }
        break;
    }
}

static inline float filter_g(float oct)
{
    float hz = fm_clampf(50.0f * fm_exp2f(oct), 50.0f, 20000.0f);
    return fm_tanf(FM_PI * fm_minf(hz, 0.45f * SR) * (1.0f / SR));
}

static inline float lowpass(float x, float *f0, float *f1, float a1, float a2, float a3)
{
    float t3 = x - *f1;
    float t1 = a1 * *f0 + a2 * t3;
    float t2 = *f1 + a2 * *f0 + a3 * t3;
    *f0 = 2.0f * t1 - *f0;
    *f1 = 2.0f * t2 - *f1;
    return t2;
}
#endif
