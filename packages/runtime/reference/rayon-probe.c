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

/* Independent factory comparison: one fresh, unbussed note. Sum voices
 * before the track strip, ignoring both send buffers and all project FX. */
static synth_t synth;
static uint8_t params[NTRK][NTP];
static float dry[4][SY_CHUNK];

void strike(int note, int velocity)
{
    int index = 0;
    while (index < NPRESETS && strcmp(preset_nm(index), "rayon")) ++index;
    if (index == NPRESETS) __builtin_trap();
    sound_default(params[0], EG_RAYON);
    preset_sound(params[0], index);
    params[0][TP_LEVEL] = 100;
    params[0][TP_PAN] = 64;
    synth_init(&synth, params);
    synth_note_on(&synth, 0, note, velocity, 0, 1);
}
void release(void) { synth_note_off(&synth, 0, 1); }
void brightness(int value) { params[0][TP_E1] = value; }
float *voice_tap(void)
{
    memset(dry, 0, sizeof dry);
    synth_prepare(&synth, SY_CHUNK);
    for (int i = 0; i < NVOICE; ++i)
        if (v_sounding(&synth.v[i]))
            voice_render(&synth, 0, i, dry[0], dry[1], dry[2], dry[3], SY_CHUNK, 0);
    return dry[0];
}
