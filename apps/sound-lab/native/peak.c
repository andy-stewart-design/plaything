// SPDX-License-Identifier: MPL-2.0
// Single-threaded host stubs follow docs/research/peak/probe.c.
#include "presets.h"

uint32_t plat_ms(void) { static uint32_t ms; return ms += 20; }
uint32_t plat_lock(void) { return 0; }
void plat_unlock(uint32_t flags) { (void)flags; }
void eng_seq_out(int note, int velocity) { (void)note; (void)velocity; }
int plat_cpu2_on(void) { return 1; }
int plat_cpu2_run(void (*job)(uint32_t), uint32_t arg) { (void)job; (void)arg; return 0; }
int plat_cpu2_wait(void) { return 0; }

enum { frames = 128 };
static float planar[2][frames];
static float stereo[2 * frames];
static int ready;

int init(int preset)
{
    uint8_t patch[NP];
    if (ready || preset < 0 || preset >= preset_count()) return 0;
    eng_init();
    eng_two_cores = 1; // Preserve the full voice budget; run both jobs serially.
    preset_get(preset, patch);
    patch[P_ARL] = 0; // Live key-up must release even on factory latched arps.
    eng_load(patch);
    ready = 1;
    return 1;
}

void note_on(int midi, int velocity)
{
    if (ready && midi >= 0 && midi < 128) eng_note(midi, velocity);
}

void note_off(int midi) { note_on(midi, 0); }

// The DSP runs at 44.1 kHz. The returned buffer is overwritten each call.
float *render(void)
{
    if (ready) {
        eng_poll();
        eng_render(planar[0], planar[1], frames);
        for (int i = 0; i < frames; ++i) {
            stereo[2 * i] = planar[0][i];
            stereo[2 * i + 1] = planar[1][i];
        }
    }
    return stereo;
}
