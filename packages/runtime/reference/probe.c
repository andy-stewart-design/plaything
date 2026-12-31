/* SPDX-License-Identifier: GPL-3.0-only
 * Pinned SLOOP voice bus for offline checks and Sound Lab dry comparisons. */
#include "app/presets.h"
#include "browser/reference.h"
#include <string.h>

static gb_sound sound;
static gb_bus bus;
static int16_t fx[GB_FX_MEM];
static int32_t discarded[GB_BLOCK * 2];
static float output[GB_BLOCK * 2];

void init(int preset)
{
    memset(fx, 0, sizeof fx);
    memset(&bus, 0, sizeof bus);
    memset(output, 0, sizeof output);
    gb_blocks = 0;
    snd_init(&sound, fx, 0);
    if (preset == 3) {
        /* Browser INIT is not the native gb_patch_default fallback. */
        reference_patch(&sound.trk[0].patch);
    } else {
        if (preset < 0 || preset > 2) __builtin_trap();
        const char *name = preset == 0 ? "TRAP PLUCK" : preset == 1 ? "WARM PAD" : "SYN BRASS";
        int i = 0;
        while (i < gb_npresets && strcmp(gb_presets[i].name, name) != 0) ++i;
        if (i == gb_npresets) __builtin_trap();
        preset_apply(&sound, 0, i);
    }
    sm_jump(&sound.trk[0].send_cho, 0);
    sm_jump(&sound.trk[0].send_dly, 0);
    sm_jump(&sound.trk[0].send_rev, 0);
}
void note_on(int note, int velocity) { snd_note_on(&sound, GB_OWNER(OWN_KEY, 0), 0, note, (float)velocity / 127.0f); }
void note_off(int note) { snd_note_off(&sound, GB_OWNER(OWN_KEY, 0), 0, note); }
void cutoff(int value) { gb_patch_set(&sound.trk[0].patch, SP_E4, value); }
float *render(void)
{
    snd_render_voices(&sound, &bus, 0, 1);
    for (int n = 0; n < GB_BLOCK; ++n) {
        output[2*n] = bus.live & 1 ? bus.l[0][n] : 0;
        output[2*n+1] = bus.live & 1 ? bus.r[0][n] : 0;
    }
    /* Native mix advances tracks_tick and gb_blocks for the next block. */
    snd_mix(&sound, &bus, 0, discarded);
    return output;
}
