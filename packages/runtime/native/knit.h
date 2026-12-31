/* SPDX-License-Identifier: MPL-2.0
 * LOOM-8 Knit dry voice, adapted from fm1-loom 052be23 (C) 2026 Charles Vestal. */
#ifndef PLAYTHING_KNIT_H
#define PLAYTHING_KNIT_H
#include <stdint.h>

#define KNIT_VOICES 6

typedef struct {
    float lo, band;   /* key-tracked high-pass */
    float lp[4];      /* two low-pass sections */
} KnitChannel;

typedef struct {
    uint32_t rng, age;
    int note, stage;
    float phase[4], step[4], hp, width, cutoff;
    KnitChannel channel[2];
    float amp, amp_cur, gain, target_gain;
    float fade;
    int pending_note, pending_velocity, pending_held;
} KnitVoice;

typedef struct {
    KnitVoice voices[KNIT_VOICES];
    uint32_t age;
    float lfo_phase;
    int width;
} Knit;

void knit_init(Knit *part);
void knit_on(Knit *part, int note, int velocity);
void knit_off(Knit *part, int note);
void knit_width(Knit *part, int value);
void knit_render(Knit *part, float *out);
#endif
