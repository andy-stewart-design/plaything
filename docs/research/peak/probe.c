// SPDX-License-Identifier: MPL-2.0
// Offline measurement only. Host stubs follow ArchivOne's PEAK app/tests/render.c.
#include "presets.h"
#include <stdio.h>
#include <stdlib.h>

uint32_t plat_ms(void) { static uint32_t ms; return ms += 20; }
uint32_t plat_lock(void) { return 0; }
void plat_unlock(uint32_t flags) { (void)flags; }
void eng_seq_out(int note, int velocity) { (void)note; (void)velocity; }
int plat_cpu2_on(void) { return 1; }
int plat_cpu2_run(void (*job)(uint32_t), uint32_t arg) { (void)job; (void)arg; return 0; }
int plat_cpu2_wait(void) { return 0; }

enum { frames = 128 * 689 };
static float stereo[2][frames];

// One take per fresh process or WASM instance: patch loads don't clear all state.
float *take(int index, int dry, int chord)
{
    const int notes[] = {60, 64, 67};
    int count = chord ? 3 : 1;
    uint8_t patch[NP];
    if (index < 0 || index >= preset_count()) return NULL;
    eng_init();
    eng_two_cores = 1; // Full voice budget; declining dispatch runs both jobs serially.
    preset_get(index, patch);
    if (dry) {
        patch[P_X1Z] = patch[P_X2Z] = patch[P_X3Z] = patch[P_X4Z] = patch[P_MSP] = 64;
        patch[P_DIS] = patch[P_CHL] = patch[P_DLL] = patch[P_RVL] = 0;
    }
    eng_load(patch);
    for (int k = 0; k < count; ++k) eng_note(notes[k], 100);
    for (int n = 0; n < frames; n += 128) {
        if (n == 172 * 128) {
            eng_latch(0);
            for (int k = 0; k < count; ++k) eng_note(notes[k], 0);
        }
        eng_poll();
        eng_render(stereo[0] + n, stereo[1] + n, 128);
    }
    return stereo[0];
}

#ifndef __EMSCRIPTEN__
int main(int argc, char **argv)
{
    if (argc == 1) {
        printf("id\tname\tcategory");
        for (int k = 0; k < NP; ++k) printf("\t%s", PARAM_ID[k]);
        puts("");
        for (int i = 0; i < preset_count(); ++i) {
            uint8_t patch[NP];
            preset_get(i, patch);
            printf("%d\t%s\t%s", i, preset_name(i), CAT_NAME[preset_cat(i)]);
            for (int k = 0; k < NP; ++k) printf("\t%u", patch[k]);
            puts("");
        }
        return 0;
    }
    if (argc != 4 || !take(atoi(argv[1]), atoi(argv[2]), atoi(argv[3]))) return 1;
    return fwrite(stereo, sizeof stereo, 1, stdout) != 1;
}
#endif
