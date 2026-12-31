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

// Slot-local stand-ins for the panel buttons and performance inputs used by
// the factory matrices. PEAK initializes expression at full and bend at center.
enum { ANIM1, ANIM2, WHEEL, AFTER, EXPR, BREATH, BEND, TUNE, n_inputs };
static int inputs[n_inputs] = { [EXPR] = 127, [BEND] = 64 };

void tempo(int bpm)
{
    if (ready && bpm >= 40 && bpm <= 240) eng_global()->bpm = (uint16_t)bpm;
}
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
        // A new voice starts with zero pressure, even with the slider up.
        if (inputs[AFTER]) eng_midi(0xD0, inputs[AFTER], 0);
        eng_render(planar[0], planar[1], frames);
        for (int i = 0; i < frames; ++i) {
            stereo[2 * i] = planar[0][i];
            stereo[2 * i + 1] = planar[1][i];
        }
    }
    return stereo;
}

// Do not move the original 57 parameters or the five following bypasses:
// their IDs are stored in users' variations.
static const int legacy[] = {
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
enum { n_legacy = sizeof legacy / sizeof legacy[0], native_base = 64, input_base = 320 };
_Static_assert(n_legacy == 57 && n_legacy + bypass_count <= native_base &&
               native_base + NP <= input_base, "check PEAK variation IDs");

// The generator groups the actual firmware keys, not a second positional
// copy of the entire patch. Keep latch disabled for live note-off.
#define X(key, label, kind, lo, hi, def, names) { #key, #kind },
static const struct { const char *key, *kind; } fields[] = { PARAMS(X) };
#undef X
const char *control_key(unsigned p) { return p < NP ? fields[p].key : 0; }
const char *control_kind(unsigned p) { return p < NP ? fields[p].kind : 0; }
const char *control_choice(unsigned p, int v)
{
    if (p >= NP || !PARAM[p].names || v < PARAM[p].lo || v > PARAM[p].hi) return 0;
    return PARAM[p].names[v];
}
int control_id(int p)
{
    if ((unsigned)p >= NP || p == P_ARL) return -1;
    for (int i = 0; i < n_legacy; i++)
        if (legacy[i] == p) return i;
    return native_base + p;
}

static int parameter(int id)
{
    if ((unsigned)id < n_legacy) return legacy[id];
    if (id < native_base || id >= native_base + NP) return -1;
    int p = id - native_base;
    return control_id(p) == id ? p : -1;
}
static int is_bypass(int id) { return id >= n_legacy && id < n_legacy + bypass_count; }
static int is_input(int id) { return id >= input_base && id < input_base + n_inputs; }

int control_value(int id)
{
    if (is_bypass(id)) return lab_peak_bypass[id - n_legacy];
    if (is_input(id)) return inputs[id - input_base];
    int p = parameter(id);
    return p < 0 ? -1 : eng_get(p);
}
int control_min(int id)
{
    if (id == input_base + TUNE) return -50;
    int p = parameter(id);
    return p < 0 ? 0 : PARAM[p].lo;
}
int control_max(int id)
{
    if (is_bypass(id)) return 1;
    if (is_input(id)) {
        int k = id - input_base;
        return k <= ANIM2 ? 1 : k == TUNE ? 50 : 127;
    }
    int p = parameter(id);
    return p < 0 ? -1 : PARAM[p].hi;
}

static void set_input(int k, int value)
{
    inputs[k] = value;
    switch (k) {
    case ANIM1: case ANIM2: eng_animate(k, value); break;
    case WHEEL: eng_midi(0xB0, 1, value); break;
    case AFTER: eng_midi(0xD0, value, 0); break;
    case EXPR: eng_midi(0xB0, 11, value); break;
    case BREATH: eng_midi(0xB0, 2, value); break;
    case BEND: eng_midi(0xE0, 0, value); break;
    case TUNE: eng_global()->tune = (int8_t)value; break;
    }
}

void edit(int id, int value)
{
    if (!ready || value < control_min(id) || value > control_max(id)) return;
    if (is_bypass(id)) lab_peak_bypass[id - n_legacy] = value;
    else if (is_input(id)) set_input(id - input_base, value);
    else eng_set(parameter(id), value);
}
