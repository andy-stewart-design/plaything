/* SPDX-License-Identifier: MPL-2.0
 * Two-operator Rayon extracted from LOOM-8 app/dsp/synth.c, revision 052be23
 * (Copyright Charles Vestal). Requires fm1-base fastmath.h, revision 3d3fb89.
 * Native 44100 Hz / 64 sample cadence; excludes the Stack and Layer operators.
 */
#ifndef PLAYTHING_RAYON_FM_H
#define PLAYTHING_RAYON_FM_H
#include "rayon.h"
#include "fastmath.h"

static inline void rayon_fm_start(RayonFm *v)
{
    *v = (RayonFm){0};
    v->fall_state = v->tine_state = 1.0f;
}

/* The last three controls are the already converted voice_pages values. */
static inline void rayon_fm_prepare(RayonFm *v, float freq, float velocity, float bright, float ratio,
                                    float edge, float tine, float fall, float floor_level, float keyscale)
{
    static const float ratios[16] = {0.5f, 0.6666667f, 0.75f, 1.25f, 1.3333334f, 1.4142135f, 1.5f, 1.75f,
                                     2.0f, 2.5f, 3.0f, 3.5f, 4.0f, 5.0f, 7.0f, 8.0f};
    float r = ratio * 100.0f, actual, vs = 0.4f + 0.6f * velocity;
    if (r <= 50.0f) actual = fm_exp2f(r * 0.6f * (1.0f / 1200.0f));
    else {
        int k = (int)((r - 51.0f) * (15.99f / 49.0f));
        actual = ratios[k < 0 ? 0 : k > 15 ? 15 : k];
    }
    v->dc = fm_minf(freq * (1.0f / 44100.0f), 0.45f);
    v->dm = fm_minf(freq * actual * (1.0f / 44100.0f), 0.45f);
    v->index = bright * bright * 5.0f * vs;
    if (keyscale > 0.0f && freq > 130.81f)
        v->index *= fm_exp2f(-keyscale * fm_log2f(freq * (1.0f / 130.81f)));
    v->base_index = v->index;
    v->fb = edge * 1.3f;
    v->tine_delta = freq * 14.0f * (1.0f / 44100.0f);
    v->tine_level = v->tine_delta < 0.45f ? tine * 0.5f * vs : 0.0f;
    v->fall = fall;
    v->floor_level = floor_level;
}

static inline float rayon_sine(float phase)
{
    float x = phase - fm_floorf(phase + 0.5f);
    if (x > 0.25f) x = 0.5f - x;
    else if (x < -0.25f) x = -0.5f - x;
    float x2 = x * x;
    return x * (((-7.099341583e+01f * x2 + 8.134076691e+01f) * x2
                 - 4.133714294e+01f) * x2 + 6.283164024e+00f);
}

static inline float rayon_step(float phase, float delta)
{
    phase += delta;
    return phase >= 1.0f ? phase - 1.0f : phase;
}

static inline void rayon_fm_render(RayonFm *v, float out[64])
{
    if (v->fall > 0.0f) {
        v->index = v->base_index * (v->floor_level + (1.0f - v->floor_level) * v->fall_state);
        v->fall_state *= v->fall;
    }
    v->tine_state *= 0.994f;
    float idx = v->index * 0.25f, fb = v->fb * 0.25f;
    for (int i = 0; i < 64; ++i) {
        v->mp = rayon_step(v->mp, v->dm);
        v->cp = rayon_step(v->cp, v->dc);
        v->feedback = rayon_sine(v->mp + v->feedback * fb);
        out[i] = rayon_sine(v->cp + v->feedback * idx);
    }
    float tl = v->tine_level * v->tine_state;
    if (tl > 1e-4f) {
        for (int i = 0; i < 64; ++i) {
            v->tine_phase = rayon_step(v->tine_phase, v->tine_delta);
            out[i] += rayon_sine(v->tine_phase) * tl;
        }
    }
}
#endif
