/* Offline only: compare against the unmodified pinned LOOM generator. */
#include LOOM_SYNTH
#include "../native/rayon_fm.h"

static voice_t original;
static RayonFm extracted;
static float a[64], b[64];

void start(void) {
    memset(&original, 0, sizeof original);
    original.o[5] = original.o[7] = 1.0f;
    rayon_fm_start(&extracted);
}
void prepare(float freq, float vel, float bright, float ratio, float edge, float tine,
             float fall, float floor_level, float keyscale) {
    original.c.freq = freq; original.vel = vel;
    original.c.e[0] = bright; original.c.e[1] = ratio;
    original.c.e[2] = edge; original.c.e[3] = tine;
    original.c.ex[8] = fall; original.c.ex[9] = floor_level; original.c.ex[10] = keyscale;
    rayon_prep(&original);
    rayon_fm_prepare(&extracted, freq, vel, bright, ratio, edge, tine, fall, floor_level, keyscale);
}
void render(void) {
    rayon_chunk(&original);
    rayon_run(&original, a, 0, 64);
    rayon_fm_render(&extracted, b);
}
float *reference_buffer(void) { return a; }
float *extracted_buffer(void) { return b; }

#include "rayon-dry.c"
