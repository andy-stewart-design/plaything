/* SPDX-License-Identifier: MPL-2.0
 * LOOM-8 Rayon dry voice adapter, derived from app/dsp/synth.c and
 * tools/presets/rayon.py, fm1-loom revision 052be23. */
#ifndef PLAYTHING_RAYON_H
#define PLAYTHING_RAYON_H
#include <stdint.h>
typedef struct {
    float cp, mp, feedback, fall_state, tine_phase, tine_state;
    float dc, dm, index, base_index, fb, tine_level, tine_delta;
    float fall, floor_level;
} RayonFm;
#define RAYON_VOICES 8

typedef struct {
    RayonFm fm;
    float velocity, bright, amp, amp_cur, gain, f0, f1;
    float freq, a1, a2, a3, target_gain;
    uint32_t age;
    int note, stage;
} RayonVoice;
typedef struct {
    RayonVoice voices[RAYON_VOICES];
    uint32_t age;
    int brightness;
} Rayon;
void rayon_init(Rayon *r);
void rayon_on(Rayon *r, int note, int velocity);
void rayon_off(Rayon *r, int note);
void rayon_brightness(Rayon *r, int value);
/* Adds one 64-frame block to interleaved stereo output. */
void rayon_render(Rayon *r, float *out);
#endif
