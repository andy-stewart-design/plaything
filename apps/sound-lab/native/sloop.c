// SPDX-License-Identifier: GPL-3.0-only
// Lab-only extension to the pinned SLOOP 3 browser reactor. The sequencer's
// param/lock storage ends at SP_TRIM; never index it with the LFO or FX IDs.
#include "browser/adapter.c"

_Static_assert(SP_EFLT == 12 && SP_LRATE == 16 && SP_ESYNC == 27 &&
               SP_FTYPE == 34 && SP_IMIX == 40 && SP_SLCR == 41 && SP_SLDEPTH == 44, "update sloop-controls.mjs");

static int editable(int track, int id)
{
    if (!initialized || (unsigned)track >= SEQ_NTRK || is_kit(track)) return 0;
    int engine = sound.trk[track].patch.engine;
    return (id >= SP_EFLT && id <= SP_ESHP) ||
           (id >= SP_LRATE && id <= SP_ESYNC) ||
           (id == SP_FTYPE && engine == ENG_VA) ||
           (id >= SP_DIST && id <= SP_SLDEPTH);
}

int control_min(int id) { return (unsigned)id < SP_N ? gb_sp[id].min : 0; }
int control_max(int id) { return (unsigned)id < SP_N ? gb_sp[id].max : 0; }
int control_value(int track, int id)
{
    if (!editable(track, id)) return -128;
    return gb_pv(sound.trk[track].patch.p, id);
}
int control_edit(int track, int id, int value)
{
    if (!editable(track, id) || value < gb_sp[id].min || value > gb_sp[id].max) return 0;
    gb_patch_set(&sound.trk[track].patch, id, value);
    return 1;
}

int strip_filter(int track, float value)
{
    if (!initialized || (unsigned)track >= SEQ_NTRK || is_kit(track) ||
        !(value >= -1.0f && value <= 1.0f)) return 0;
    assign_mix(track, SEQ_LK_FILT, value, 0);
    return 1;
}

float control_hz(int value) { return gb_lfo_hz((float)value); }
float control_ms(int value) { return value ? gb_time_ms((float)value) : 0.0f; }
