/* SPDX-License-Identifier: MPL-2.0
 * Dry 'dusty pad' from LOOM-8 app/dsp/synth.c and tools/presets/knit.py
 * at 052be23, Copyright (C) 2026 Charles Vestal. The unison detune, pan and
 * key-tracked high-pass derive from NuSaw (MIT, see vendor/fm1-loom/LICENSING.md).
 * Four saws per note, no Osc 2, analog drift, Tape or send processing.
 */
#include "knit.h"
#include "loom_dsp.h"
#include <string.h>

/* Native Knit consumes seven draws on initialization and again on every
 * fresh note. Keep each physical voice's stream even when the slot is idle. */
static void phases(KnitVoice *v)
{
    uint32_t x = v->rng;
    for (int i = 0; i < 7; ++i) {
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        if (i < 4) v->phase[i] = (float)(x >> 8) * (1.0f / 16777216.0f);
    }
    v->rng = x;
}

void knit_init(Knit *part)
{
    memset(part, 0, sizeof *part);
    part->width = 100;
    for (int i = 0; i < KNIT_VOICES; ++i) {
        part->voices[i].rng = 0x2545F491u * (uint32_t)(i + 1) + 1u;
        phases(&part->voices[i]);
    }
}

void knit_width(Knit *part, int value) { part->width = value; }

static void begin(KnitVoice *v, int note, int velocity, int held)
{
    /* Four-voice row of KNIT_COEF and the middle detune segment at 35. */
    static const float offsets[] = {0, 1.0f / 3.0f, -1.0f / 3.0f, 1.0f};
    float f = frequency(note) * (1.0f / SR);
    float spread = f * 0.1102f * (0.02f + (35.0f * UNIT - 0.1f) * 0.575f);
    for (int i = 0; i < 4; ++i)
        v->step[i] = fm_clampf(f + offsets[i] * spread, 1e-6f, 0.45f);
    phases(v);
    memset(v->channel, 0, sizeof v->channel);
    v->hp = fm_minf(2.07345f * f, 0.9f);
    v->width = -1.0f;
    v->note = note;
    v->stage = held ? ATTACK : RELEASE;
    v->amp = v->amp_cur = 0.0f;
    v->target_gain = voice_gain((float)velocity * UNIT, 75);
    v->fade = 1.0f;
    v->pending_velocity = 0;
}

void knit_off(Knit *part, int note)
{
    for (int i = 0; i < KNIT_VOICES; ++i) {
        KnitVoice *v = &part->voices[i];
        if (v->pending_velocity) {
            if (v->pending_note == note) v->pending_held = 0;
        } else if (v->stage != OFF && v->note == note) v->stage = RELEASE;
    }
}

/* LOOM's knit_find specialized to four saws per voice. Past sixteen saws
 * prefer a quiet release; at six notes steal the oldest remaining gate. */
static KnitVoice *allocate(Knit *part)
{
    KnitVoice *idle = NULL, *quiet = NULL, *oldest = NULL, *latest = part->voices;
    int busy = 0;
    for (int i = 0; i < KNIT_VOICES; ++i) {
        KnitVoice *v = &part->voices[i];
        if (v->stage == OFF && !v->pending_velocity) {
            if (!idle) idle = v;
            continue;
        }
        ++busy;
        if (v->age > latest->age) latest = v;
        if (v->pending_velocity) continue;
        if (v->stage == RELEASE && (!quiet || v->amp < quiet->amp)) quiet = v;
        if (!oldest || v->age < oldest->age) oldest = v;
    }
    if (busy >= 4 && quiet) return quiet;
    if (idle) return idle;
    return oldest ? oldest : latest;
}

void knit_on(Knit *part, int note, int velocity)
{
    knit_off(part, note);
    KnitVoice *v = allocate(part);
    v->age = part->age++;
    if (v->stage == OFF && !v->pending_velocity) {
        v->gain = 0.0f;
        begin(v, note, velocity, 1);
    } else {
        v->pending_note = note;
        v->pending_velocity = velocity;
        v->pending_held = 1;
    }
}

static float saw(float *phase, float step)
{
    float p = *phase + step;
    if (p >= 1.0f) p -= 1.0f;
    *phase = p;
    float x = 2.0f * p - 1.0f;
    if (p < step) {
        float t = p * (1.0f / step);
        x -= t + t - t * t - 1.0f;
    } else if (p > 1.0f - step) {
        float t = (p - 1.0f) * (1.0f / step);
        x -= t * t + t + t + 1.0f;
    }
    return x;
}

typedef struct {
    float pan[4][2];
    float a1, a2, a3, b1, b2, b3;
    int stereo;
} Chunk;

static void prepare(KnitVoice *v, Chunk *c, float width, float cutoff)
{
    float oct = cutoff * (8.64385619f / 127.0f) + 64.0f * UNIT * (float)(v->note - 60) * (1.0f / 12.0f);
    int fresh = v->width < 0.0f;
    v->cutoff = fresh ? oct : glide(v->cutoff, oct);
    v->width = fresh ? width : glide(v->width, width);
    c->stereo = v->width > 0.001f;
    /* Inner pair 1/2; the undetuned oscillator 0 balances outer saw 3. */
    float gain = fm_rsqrtf(4.0f);
    for (int k = 1; k <= 2; ++k) {
        float angle = (1.0f + (float)k * 0.5f * v->width) * 0.78539816f;
        float l = c->stereo ? gain * (fm_cosf(angle) * 1.41421356f) : gain;
        float r = c->stereo ? gain * (fm_sinf(angle) * 1.41421356f) : gain;
        int upper = 2 * k - 1, lower = 4 - 2 * k;
        c->pan[upper][0] = c->pan[lower][1] = l;
        c->pan[upper][1] = c->pan[lower][0] = r;
    }
    /* LP24: the envelope amount is neutral, so only the LFO moves cutoff. */
    float g = filter_g(v->cutoff);
    c->a1 = 1.0f / (1.0f + g * (g + 2.0f));
    c->a2 = g * c->a1;
    c->a3 = g * c->a2;
    c->b1 = 1.0f / (1.0f + g * (g + 1.41421356f));
    c->b2 = g * c->b1;
    c->b3 = g * c->b2;
}

static float filter(KnitChannel *state, const Chunk *c, float hp, float x)
{
    float h = x - state->lo - 1.4f * state->band;
    state->band += hp * h;
    state->lo += hp * state->band;
    float *f = state->lp;
    float y = lowpass(h, &f[0], &f[1], c->a1, c->a2, c->a3);
    return lowpass(y, &f[2], &f[3], c->b1, c->b2, c->b3);
}

static void subblock(KnitVoice *v, const Chunk *c, float *out)
{
    envelope(&v->stage, &v->amp, 85, 90, 120, 96);
    float es = (v->amp - v->amp_cur) * (1.0f / 16.0f);
    float gs = (v->target_gain - v->gain) * (0.35f / 16.0f);
    float fade_step = 0.0f;
    if (v->pending_velocity) {
        float rate = (1.0f / (0.006f * SR)) / fm_maxf(v->amp_cur, 0.25f);
        fade_step = v->fade > rate * 16.0f ? -rate : -v->fade * (1.0f / 16.0f);
    }
    for (int n = 0; n < 16; ++n) {
        float l = 0.0f, r = 0.0f;
        for (int k = 0; k < 4; ++k) {
            float x = saw(&v->phase[k], v->step[k]);
            l += x * c->pan[k][0];
            r += x * c->pan[k][1];
        }
        l = filter(&v->channel[0], c, v->hp, l);
        r = c->stereo ? filter(&v->channel[1], c, v->hp, r) : l;
        v->amp_cur += es;
        v->gain += gs;
        v->fade += fade_step;
        float level = v->amp_cur * v->fade * (c->stereo ? 1.41421356f : 1.0f);
        out[2*n] += l * level * v->gain;
        out[2*n+1] += r * level * v->gain;
    }
    for (int ch = 0; ch <= c->stereo; ++ch) {
        KnitChannel *state = &v->channel[ch];
        for (int i = 0; i < 4; ++i) state->lp[i] = fm_flush(state->lp[i]);
        state->lo = fm_flush(state->lo);
        state->band = fm_flush(state->band);
    }
}

void knit_render(Knit *part, float *out)
{
    /* Wave → filter free: speed 20 (efx_lfo_hz), amount 72, sine.
     * Advance once per part, including while no notes are sounding. */
    float hz = 0.1f * fm_exp2f(12.0f * (8.22881869f / 119.0f));
    part->lfo_phase += hz * (64.0f / SR);
    if (part->lfo_phase >= 1.0f) part->lfo_phase -= 1.0f;
    float cutoff = 70.0f + fm_sin_turns(part->lfo_phase) * 8.0f * (127.0f / 63.0f);
    float width = (float)part->width * UNIT;
    for (int i = 0; i < KNIT_VOICES; ++i) {
        KnitVoice *v = &part->voices[i];
        if (v->stage == OFF && !v->pending_velocity) continue;
        Chunk c;
        prepare(v, &c, width, cutoff);
        for (int n = 0; n < 64; n += 16) {
            if (v->pending_velocity && v->fade <= 0.0f) {
                begin(v, v->pending_note, v->pending_velocity, v->pending_held);
                prepare(v, &c, width, cutoff);
            }
            subblock(v, &c, out + 2*n);
        }
    }
}
