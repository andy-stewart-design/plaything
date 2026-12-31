/* Original LOOM voice tap, before strip, sends and project effects.
 * Included after the unmodified vendor synth.c in each isolated probe. */
static synth_t synth;
static uint8_t params[NTRK][NTP];
static float dry[4][SY_CHUNK];
static float interleaved[2 * SY_CHUNK];
static uint32_t tags[128], next_tag;

void init(int id)
{
    if (id != 2 && id != 3) __builtin_trap();
    const char *name = id == 2 ? "rayon" : "dusty pad";
    int index = 0;
    while (index < NPRESETS && strcmp(preset_nm(index), name)) ++index;
    if (index == NPRESETS) __builtin_trap();
    memset(params, 0, sizeof params);
    memset(tags, 0, sizeof tags);
    next_tag = 0;
    sound_default(params[0], id == 2 ? EG_RAYON : EG_KNIT);
    preset_sound(params[0], index);
    if (id == 3) {
        /* Tape wow and ring can affect voices even before the bus tap. */
        for (int q = 0; q < 2; ++q) params[0][TP_SLOT[q][SL_EF]] = EF_OFF;
        params[0][TP_SEND1] = params[0][TP_SEND2] = 0;
    }
    params[0][TP_LEVEL] = 100;
    params[0][TP_PAN] = 64;
    synth_init(&synth, params);
}
void note_off(int note)
{
    if (note < 0 || note > 127) return;
    if (tags[note]) synth_note_off(&synth, 0, tags[note]);
    tags[note] = 0;
}
void note_on(int note, int velocity)
{
    if (note < 0 || note > 127) return;
    note_off(note);
    if (++next_tag == 0) ++next_tag;
    tags[note] = next_tag;
    synth_note_on(&synth, 0, note, velocity, 0, next_tag);
}
void brightness(int value) { params[0][TP_E1] = value; }
void width(int value) { params[0][TP_E4] = value < 0 ? 0 : value > 127 ? 127 : value; }
float *voice_tap(void)
{
    memset(dry, 0, sizeof dry);
    synth_prepare(&synth, SY_CHUNK);
    for (int i = 0; i < NVOICE; ++i)
        if (v_sounding(&synth.v[i]))
            voice_render(&synth, 0, i, dry[0], dry[1], dry[2], dry[3], SY_CHUNK, 0);
    return dry[0];
}
#ifndef RAYON_OFFLINE
float *render(void)
{
    voice_tap();
    for (int i = 0; i < SY_CHUNK; ++i) {
        interleaved[2*i] = dry[0][i];
        interleaved[2*i+1] = dry[1][i];
    }
    return interleaved;
}
#else
void strike(int note, int velocity) { init(2); note_on(note, velocity); }
void release(void) { for (int i = 0; i < 128; ++i) note_off(i); }
#endif
