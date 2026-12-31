/* SPDX-License-Identifier: GPL-3.0-only
 * Dry ANALOG parts. Adapted from SLOOP 3 (74f5a83), engine/sound.c and
 * app/{presets,preset_data}.c. Include the implementation for the private
 * env_run, seg_k and mix32 helpers. Unused mixer/FX paths are dead-stripped. */
#include "engine/sound.c"
#include "rayon.h"
#include "knit.h"
#include "va-bank.h"

extern const gb_engine gb_eng_va;
const gb_engine *const gb_engines[] = { [ENG_VA] = &gb_eng_va };
const int gb_nengines = 1;

enum { VOICES = 8, PARTS = 3, TRAP_PLUCK = 0, WARM_PAD, RAYON, DUSTY_PAD };
_Static_assert(GB_BLOCK == 64, "LOOM voices render one 64-frame chunk per interval");
typedef struct {
    double start;
    int frames;
    float bpm;
} Interval;

typedef struct {
    gb_track track;
    gb_voice voices[VOICES + GB_NTAIL];
    uint32_t next_age;
} Analog;

/* This dry path uses unsynced envelopes and a free-rate sine LFO.
 * Like tracks_tick, prepare the cached values for the NEXT block. */
static float frames(const gb_patch *patch, int key)
{
    return gb_time_ms((float)gb_pv(patch->p, key)) * (0.001f * GB_SR);
}

static void prepare(gb_track *track, int count)
{
    const gb_patch *patch = &track->patch;
    float attack = frames(patch, SP_ATK);
    track->att_inc = attack < 1.0f ? 1.0f : 1.0f / attack;
    track->dec_k = seg_k(frames(patch, SP_DEC));
    track->rel_k = seg_k(frames(patch, SP_REL));
    track->sus = (float)gb_pv(patch->p, SP_SUS) * (1.0f / 128.0f);
    float turns = gb_lfo_hz((float)gb_pv(patch->p, SP_LRATE)) * (float)count * GB_ISR;
    track->lfo_ph += (uint32_t)(turns * 4294967296.0f);
    track->lfo = gb_sin_turn((float)track->lfo_ph * (1.0f / 4294967296.0f));
}

/* Prepare a track on load; DSP tables are initialized once, separately. */
static void preset(gb_track *track, const sloop_va_bank_entry *entry)
{
    gb_patch *patch = &track->patch;
    gb_patch_default(patch, ENG_VA);
    /* snd_init ticks the default envelope and LFO before preset_apply. */
    prepare(track, GB_BLOCK);
    patch->engine = entry->patch_header[0];
    patch->poly = entry->patch_header[1];
    patch->unison = entry->patch_header[2];
    patch->protect = entry->patch_header[3];
    memcpy(&patch->gain, &entry->gain_bits, sizeof patch->gain);
    memcpy(patch->p, entry->param_bits, sizeof patch->p);
}

__attribute__((constructor)) static void setup(void)
{
    gb_tables_init();
}

/* Native track limit, not the firmware's global voice-pressure heuristic.
 * Continue the displaced voice in a bounded fade slot. */
static void steal(Analog *a, gb_voice *v)
{
    gb_voice *tail = &a->voices[VOICES];
    for (int i = VOICES; i < VOICES + GB_NTAIL; ++i) {
        gb_voice *candidate = &a->voices[i];
        if (candidate->state == V_FREE) { tail = candidate; break; }
        if (candidate->kill < tail->kill) tail = candidate;
    }
    *tail = *v;
    tail->state = V_KILL;
    tail->kill = GB_KILL_FRAMES;
    v->state = V_FREE;
}

static void start(Analog *a, gb_track *track, int note, int velocity)
{
    gb_voice *slot = NULL, *oldest = NULL;
    int sounding = 0;
    for (int i = 0; i < VOICES; ++i) {
        gb_voice *v = &a->voices[i];
        if (v->state == V_FREE) {
            if (!slot) slot = v;
            continue;
        }
        if (v->state == V_ON) sounding = 1;
        if (v->note == note) slot = v;
        if (!oldest || (v->state == V_REL && oldest->state != V_REL) ||
            (v->state == oldest->state && a->next_age - v->age > a->next_age - oldest->age))
            oldest = v;
    }
    /* Phrase restart resets the phase, not the already prepared value. */
    if (!sounding) track->lfo_ph = 0;
    if (!slot) {
        slot = oldest;
        steal(a, slot);
    }
    int fresh = slot->state == V_FREE;
    if (fresh) {
        memset(slot, 0, sizeof *slot);
        slot->seed = mix32((a->next_age + 1u) * 0x9E3779B9u ^ (uint32_t)note * 0x85EBCA6Bu) | 1u;
    }
    slot->age = a->next_age++;
    slot->state = V_ON;
    slot->note = note;
    slot->pitch = (float)note;
    slot->vel = (float)velocity / 127.0f;
    slot->eg = EG_ATT;
    slot->pan_l = slot->pan_r = track->patch.gain;
    gb_eng_va.start(slot, &track->patch, fresh);
}

static void analog_render(Analog *a, gb_track *track, const Interval *interval, float *out, gb_bus *bus)
{
    const gb_patch *patch = &track->patch;
    float trim = gb_db(0.5f * (float)gb_pv(patch->p, SP_TRIM));
    if (bus) { bus->live = 0; memset(bus->pk, 0, sizeof bus->pk); }
    for (int i = 0; i < VOICES + GB_NTAIL; ++i) {
        gb_voice *v = &a->voices[i];
        if (v->state == V_FREE) continue;
        float peak = 0.0f;
        int first = bus && !(bus->live & 1);
        float envelope[GB_BLOCK], samples[GB_BLOCK];
        gb_mod m = {0};
        m.env0 = v->env;
        env_run(v, track, envelope);
        m.env1 = v->env;
        m.pitch = v->pitch;
        m.dt = gb_minf(gb_note_hz(m.pitch) * GB_ISR, 0.45f);
        float depth = (float)gb_pv(patch->p, SP_EFLT) + (v->vel > 110.0f / 127.0f ? 24.0f : 0.0f);
        m.cut0 = m.env0 * depth;
        m.cut = m.env1 * depth;
        m.lfo = track->lfo;
        m.shape = 64.0f + m.lfo * (float)gb_pv(patch->p, SP_LSHP);
        gb_eng_va.render(v, patch, &m, samples);
        float gain = 0.70710678f * (v->pan_l * trim);
        float fade = (float)v->kill * (1.0f / GB_KILL_FRAMES);
        for (int n = 0; n < GB_BLOCK; ++n) {
            float x = samples[n] * (envelope[n] * v->vel);
            if (v->state == V_KILL) {
                x *= fade;
                fade = gb_maxf(0.0f, fade - 1.0f / GB_KILL_FRAMES);
            }
            if (bus) {
                float ax = gb_absf(x); if (ax > peak) peak = ax;
                if (first) bus->l[0][n] = bus->r[0][n] = x * gain;
                else { bus->l[0][n] += x * gain; bus->r[0][n] += x * gain; }
            } else { out[2*n] += x * gain; out[2*n+1] += x * gain; }
        }
        if (bus) { bus->live |= 1; bus->pk[0] += peak; v->level = peak; }
        if (v->state == V_KILL) {
            v->kill -= GB_BLOCK;
            if (v->kill <= 0) v->state = V_FREE;
        }
        if (v->eg == EG_IDLE) v->state = V_FREE;
    }
    if (!bus) prepare(track, interval->frames);
}

/* Private host ABI. Parts never share allocation, noise or modulation state.
 * The JS bridge validates event addresses, MIDI values and generations. */
typedef struct {
    int engine;
    union { Analog analog; Rayon rayon; Knit knit; };
} Part;
enum { EMPTY, ANALOG, ENGINE_RAYON, ENGINE_KNIT };
static Part parts[PARTS];
static gb_sound rack;
static gb_bus full_bus;
#ifdef FULL_DIAGNOSTIC
static float full_taps[4 * GB_BLOCK];
float *full_diagnostic_taps(void) { return full_taps; }
#endif
static int16_t full_fx[GB_FX_MEM], full_punch[GB_PUNCH_MEM];
static int32_t full_out[2 * GB_BLOCK];
static float full_float[2 * GB_BLOCK];
static int full_active, full_initialized;
static float taps[PARTS][2 * GB_BLOCK], mix[2 * GB_BLOCK];

/* Reject settings this dry renderer does not implement: articulation, synced or
 * non-sine LFOs, pitch/filter/amp LFO and pitch/shape envelope modulation.
 * Transpose and arp are host/sequencer behavior; sends are outside Dry. */
static int supported(const sloop_va_bank_entry *entry, const gb_patch *patch)
{
    const float *q = patch->p;
    return entry->patch_header[0] == ENG_VA && entry->patch_header[1] == VOICES &&
        entry->patch_header[2] == 1 && !entry->patch_header[3] &&
        !gb_pv(q, SP_VOICE) && !gb_pv(q, SP_GLIDE) && !gb_pv(q, SP_ALLOC) &&
        !gb_pv(q, SP_ESYNC) && !gb_pv(q, SP_LSYNC) && !gb_pv(q, SP_LWAVE) &&
        !gb_pv(q, SP_LPHASE) && !gb_pv(q, SP_LFADE) && !gb_pv(q, SP_LTRIG) &&
        !gb_pv(q, SP_LPOL) && !gb_pv(q, SP_LPIT) && !gb_pv(q, SP_LFLT) &&
        !gb_pv(q, SP_LAMP) && !gb_pv(q, SP_EPIT) && !gb_pv(q, SP_ESHP);
}

int load_analog(int part, int bank_id)
{
    if (part < 0 || part >= PARTS || (part == 0 && full_initialized)) return 0;
    const sloop_va_bank_entry *entry = NULL;
    for (size_t i = 0; i < SLOOP_VA_BANK_COUNT; ++i)
        if (sloop_va_bank[i].id == bank_id) { entry = &sloop_va_bank[i]; break; }
    if (!entry) return 0;
    gb_track track = {0};
    preset(&track, entry);
    if (!supported(entry, &track.patch)) return 0;
    Part *p = &parts[part];
    if (part == 0) full_active = 0;
    memset(p, 0, sizeof *p);
    p->engine = ANALOG;
    p->analog.track = track;
    return 1;
}

int load(int part, int id)
{
    if (part < 0 || part >= PARTS || id < -1 || id > DUSTY_PAD || (part == 0 && full_initialized)) return 0;
    /* The legacy recipe IDs are host aliases, not indices into the bank. */
    if (id == TRAP_PLUCK) return load_analog(part, 10);
    if (id == WARM_PAD) return load_analog(part, 13);
    Part *p = &parts[part];
    if (part == 0) full_active = 0;
    memset(p, 0, sizeof *p);
    if (id == DUSTY_PAD) { p->engine = ENGINE_KNIT; knit_init(&p->knit); }
    else if (id == RAYON) { p->engine = ENGINE_RAYON; rayon_init(&p->rayon); }
    return 1;
}
void note_on(int part, int note, int velocity)
{
    Part *p = &parts[part];
    if (p->engine == ENGINE_KNIT) knit_on(&p->knit, note, velocity);
    else if (p->engine == ENGINE_RAYON) rayon_on(&p->rayon, note, velocity);
    else if (p->engine == ANALOG) start(&p->analog, part == 0 && full_active ? &rack.trk[0] : &p->analog.track, note, velocity);
}
void note_off(int part, int note)
{
    Part *p = &parts[part];
    if (p->engine == ENGINE_KNIT) {
        knit_off(&p->knit, note);
        return;
    }
    if (p->engine == ENGINE_RAYON) {
        rayon_off(&p->rayon, note);
        return;
    }
    if (p->engine != ANALOG) return;
    for (int i = 0; i < VOICES; ++i) {
        gb_voice *v = &p->analog.voices[i];
        if (v->state == V_ON && v->note == note) {
            v->state = V_REL;
            v->eg = EG_REL;
        }
    }
}
void cutoff(int part, int value)
{
    if (parts[part].engine == ANALOG)
        gb_patch_set(part == 0 && full_active ? &rack.trk[0].patch : &parts[part].analog.track.patch, SP_E4, value);
}
void brightness(int part, int value)
{
    if (parts[part].engine == ENGINE_RAYON) rayon_brightness(&parts[part].rayon, value);
}
void width(int part, int value)
{
    if (parts[part].engine == ENGINE_KNIT) knit_width(&parts[part].knit, value);
}
float *tap(int part) { return taps[part]; }
float *render(double frame, float bpm)
{
    const Interval interval = {frame, GB_BLOCK, bpm};
    memset(mix, 0, sizeof mix);
    for (int i = 0; i < PARTS; ++i) {
        memset(taps[i], 0, sizeof taps[i]);
        Part *p = &parts[i];
        if (p->engine == EMPTY) continue;
        if (p->engine == ENGINE_KNIT) knit_render(&p->knit, taps[i]);
        else if (p->engine == ENGINE_RAYON) rayon_render(&p->rayon, taps[i]);
        else analog_render(&p->analog, &p->analog.track, &interval, taps[i], NULL);
        /* Fixed headroom, independent of the other part's activity. */
        for (int n = 0; n < 2 * GB_BLOCK; ++n) mix[n] += 0.25f * taps[i][n];
    }
    return mix;
}

/* Full owns slot zero's existing allocator, with the native rack owning its track. */
int full_init(int bank_id)
{
    if (full_initialized || (bank_id != 194 && bank_id != 10 && bank_id != 13)) return 0;
    if (!load_analog(0, bank_id)) return 0;
    const sloop_va_bank_entry *entry = NULL;
    for (size_t i = 0; i < SLOOP_VA_BANK_COUNT; ++i)
        if (sloop_va_bank[i].id == bank_id) { entry = &sloop_va_bank[i]; break; }
    memset(full_fx, 0, sizeof full_fx);
    memset(full_punch, 0, sizeof full_punch);
    memset(&full_bus, 0, sizeof full_bus);
    gb_blocks = 0;
    snd_init(&rack, full_fx, full_punch);
    rack.beat = GB_SR * 0.5f; rack.grid = -1.0f;
    sm_jump(&rack.master, 0.5f); rack.mix_gain = 2.0f;
    snd_mix(&rack, &full_bus, NULL, full_out);
    rack.trk[0].patch = parts[0].analog.track.patch;
    gb_smooth *sends[] = { &rack.trk[0].send_cho, &rack.trk[0].send_dly, &rack.trk[0].send_rev };
    for (int i = 0; i < 3; ++i) {
        float value; memcpy(&value, &entry->send_bits[i], sizeof value);
        if (entry->jump_sends) sm_jump(sends[i], value); else sm_set(sends[i], value);
    }
    if (bank_id == 194) {
        rack.trk[0].lfo_ph = 0;
        rack.trk[0].lfo = rack.trk[0].lfo_rnd = rack.trk[0].bend = 0.0f;
        rack.trk[0].lfo_fade = 1.0f;
    }
    full_initialized = full_active = 1;
    return 1;
}
float *full_render(double frame, float bpm)
{
    const Interval interval = { frame, GB_BLOCK, bpm };
    if (!full_active) {
#ifdef FULL_DIAGNOSTIC
        memset(full_taps, 0, sizeof full_taps);
#endif
        memset(full_float, 0, sizeof full_float); return full_float;
    }
    if (bpm > 0.0f) rack.beat = (60.0f * GB_SR) / bpm;
    analog_render(&parts[0].analog, &rack.trk[0], &interval, NULL, &full_bus);
#ifdef FULL_DIAGNOSTIC
    memset(full_taps, 0, sizeof full_taps);
    int live = full_bus.live & 1;
    if (live) {
        memcpy(full_taps, full_bus.l[0], sizeof full_bus.l[0]);
        memcpy(full_taps + GB_BLOCK, full_bus.r[0], sizeof full_bus.r[0]);
    }
    int run = live || rack.trk[0].fx_tail || tfx_busy(&rack, 0);
#endif
    snd_mix(&rack, &full_bus, NULL, full_out);
#ifdef FULL_DIAGNOSTIC
    if (run) {
        memcpy(full_taps + 2 * GB_BLOCK, full_bus.l[0], sizeof full_bus.l[0]);
        memcpy(full_taps + 3 * GB_BLOCK, full_bus.r[0], sizeof full_bus.r[0]);
    }
#endif
    for (int n = 0; n < 2 * GB_BLOCK; ++n) full_float[n] = (float)full_out[n] / 8388608.0f;
    return full_float;
}
float full_limiter(void) { return rack.lim_gain; }

int full_mix(float level, float pan)
{
    if (!full_active || !(level >= 0.0f && level <= 1.0f && pan >= -1.0f && pan <= 1.0f)) return 0;
    sm_set(&rack.trk[0].level, level);
    sm_set(&rack.trk[0].pan, (pan + 1.0f) * 0.5f);
    return 1;
}
int full_sends(int chorus, int delay, int reverb)
{
    if (!full_active || chorus < 0 || chorus > 127 || delay < 0 || delay > 127 || reverb < 0 || reverb > 127) return 0;
    sm_set(&rack.trk[0].send_cho, (float)chorus * (1.0f / 127.0f));
    sm_set(&rack.trk[0].send_dly, (float)delay * (1.0f / 127.0f));
    sm_set(&rack.trk[0].send_rev, (float)reverb * (1.0f / 127.0f));
    return 1;
}
/* Panic retires this instance permanently; the host must cold-restart it. */
void full_panic(void)
{
    if (!full_active) return;
    snd_panic(&rack);
    memset(&parts[0].analog.voices, 0, sizeof parts[0].analog.voices);
    memset(&full_bus, 0, sizeof full_bus);
    memset(full_out, 0, sizeof full_out);
    memset(full_float, 0, sizeof full_float);
    full_active = 0;
}
