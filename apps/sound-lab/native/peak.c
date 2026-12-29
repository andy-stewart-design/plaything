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
// Lab-only processing switches, applied after native modulation.
enum { bypass_count = 5 };
int lab_peak_bypass[bypass_count];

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

// Stable lab IDs index this deliberately limited set of native parameters.
static const int editable[] = {
    P_O1WAV, P_O1SHP, P_O1DEN, P_O1DET, P_O1VSY,
    P_O2WAV, P_O2SHP, P_O2DEN, P_O2DET, P_O2VSY,
    P_O3WAV, P_O3SHP, P_O3DEN, P_O3DET, P_O3VSY,
    P_LV1, P_LV2, P_LV3, P_LVR, P_LVN,
    P_FSH, P_FSL, P_FRQ, P_RES, P_OVD, P_FPD, P_FEA, P_FE1, P_FL1, P_KEY,
    P_EAA, P_EAH, P_EAD, P_EAS, P_EAR,
    P_E1A, P_E1H, P_E1D, P_E1S, P_E1R,
    P_E2A, P_E2H, P_E2D, P_E2S, P_E2R,
    P_UDT, P_USP,
    P_DIS, P_CHL, P_CHR, P_CHD, P_DLL, P_DLT, P_DLF, P_RVL, P_RVT, P_RVS
};
enum { param_count = sizeof editable / sizeof editable[0] };
static int is_param(int id) { return id >= 0 && id < param_count; }
static int is_bypass(int id) { return id >= param_count && id < param_count + bypass_count; }

int control_value(int id)
{
    if (is_param(id)) return eng_get(editable[id]);
    return is_bypass(id) ? lab_peak_bypass[id - param_count] : -1;
}

int control_min(int id) { return is_param(id) ? PARAM[editable[id]].lo : 0; }
int control_max(int id) { return is_param(id) ? PARAM[editable[id]].hi : is_bypass(id); }

void edit(int id, int value)
{
    if (!ready || value < control_min(id) || value > control_max(id)) return;
    if (is_param(id)) eng_set(editable[id], value);
    else if (is_bypass(id)) lab_peak_bypass[id - param_count] = value;
}
