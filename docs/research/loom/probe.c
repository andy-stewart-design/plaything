// SPDX-License-Identifier: GPL-3.0-only
// Independent host experiment for LOOM-8 052be23, not a Plaything audio backend.
#include <stdio.h>
#include <stdlib.h>
#include "engine.c" // Native note callbacks and the stereo mix before output conversion.
#include "cuts.c"

// No hardware, second core, profiling clock or external input.
static void host_midi_out(uint32_t packet) { (void)packet; }
uint32_t plat_lock(void) { return 0; }
void plat_unlock(uint32_t flags) { (void)flags; }
uint32_t plat_ticks24(void) { return 0; }
uint32_t plat_cycles(void) { return 0; }
int plat_midi_in(uint32_t *packet, int *port) { (void)packet; (void)port; return 0; }
uint32_t plat_midi_in_t24(void) { return 0; }
uint32_t plat_midi_in_from(void) { return 0; }
void plat_midi_send(uint32_t packet, uint32_t to) { (void)packet; (void)to; }
void plat_bta_job_keep(int on) { (void)on; }
void plat_bta_job(void) {}
int plat_bta_job_pending(void) { return 0; }
int plat_bta_streams(void) { return 0; }
int plat_cpu2_busy(void) { return 0; }
int plat_cpu2_on(void) { return 0; }
int plat_cpu2_barred(void) { return 0; }
void plat_cpu2_sync(void) {}

enum { BLOCK = 256, BLOCKS = 517, HOLD = 172, TRACK = 1 };
enum { NO_SENDS = 1, NO_INSERTS = 2, ZERO_KNIT_WIDTH = 4 };
static struct {
    float mix[BLOCK * 2];
    int32_t pcm[BLOCK * 2];
} capture[BLOCKS];

static int eligible(int id)
{
    switch (preset_eng(id)) {
    case EG_KNIT: case EG_RAYON: case EG_JACQUARD: case EG_BELLOWS:
    case EG_CANE: case EG_VOILE: case EG_ACID: case EG_LACE: case EG_TARTAN:
        return 1;
    default: return 0;
    }
}

// One fresh process or WASM instance per take. Preserve factory octave and voicing.
void *take(int id, int bypass, int chord)
{
    if (id < 0 || id >= NPRESETS || !eligible(id)) return NULL;
    project_defaults();
    proj.send_notes = 0;
    proj.metronome = SEQ_METRO_OFF;
    sound_default(proj.trk[0].par, EG_KNIT); // No kit allocation.
    uint8_t *p = proj.trk[TRACK].par;
    sound_default(p, preset_eng(id));
    preset_sound(p, id);
    if (bypass & NO_SENDS) {
        p[TP_SEND1] = p[TP_SEND2] = 0;
        proj.trk[AUX_FX1].par[TP_CMIX] = proj.trk[AUX_FX2].par[TP_CMIX] = 0;
    }
    if (bypass & NO_INSERTS) p[TP_CTYPE] = p[TP_ITYPE] = EF_OFF;
    if ((bypass & ZERO_KNIT_WIDTH) && preset_eng(id) == EG_KNIT) p[TP_E4] = 0;
    for (int t = 0; t < NALLTRK; ++t) memcpy(proj_par[t], proj.trk[t].par, NTP);
    engine_lookahead(0);
    engine_init(&pats, proj_par);
    project_apply();
    engine_render(capture[0].pcm, BLOCK, 4096); // Discard one setup block.

    const int notes[] = {60, 64, 67};
    const int count = chord ? 3 : 1;
    for (int k = 0; k < count; ++k) s_note_on(NULL, TRACK, notes[k], 100, 0, k + 1);
    for (int b = 0; b < BLOCKS; ++b) {
        if (b == HOLD)
            for (int k = 0; k < count; ++k) s_note_off(NULL, TRACK, k + 1);
        engine_render(capture[b].pcm, BLOCK, 4096);
        for (int i = 0; i < BLOCK; ++i) {
            capture[b].mix[2*i] = mix_l[i];
            capture[b].mix[2*i+1] = mix_r[i];
        }
    }
    return capture;
}

#ifndef __EMSCRIPTEN__
#include "presets_full.h"
int main(int argc, char **argv)
{
    if (argc == 1) {
        // Check the real compressed loader against the generator's uncompressed table.
        for (int id = 0; id < NPRESETS; ++id) {
            uint8_t p[NTP] = {0};
            preset_sound(p, id);
            for (int i = 0; i < PS_N; ++i)
                if (p[i < NTP_SOUND ? i : PS_X[i - NTP_SOUND]] != PRESET_FULL[id][i]) return 1;
            printf("%d\t%s\t%s\t%s\t%d\t%d\t%d\t%d\t%d\t%d\t%d\n", id,
                   nm_at(EG_NAME, preset_eng(id)), preset_nm(id), nm_at(RL_NAME, preset_role(id)),
                   eligible(id), p[TP_CTYPE], p[TP_ITYPE], p[TP_SEND1], p[TP_SEND2], p[TP_E3], p[TP_E4]);
        }
        return 0;
    }
    if (argc != 4 || !take(atoi(argv[1]), atoi(argv[2]), atoi(argv[3]))) return 1;
    return fwrite(capture, sizeof capture, 1, stdout) != 1;
}
#endif
