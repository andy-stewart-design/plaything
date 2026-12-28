/* SPDX-License-Identifier: GPL-3.0-only */
#include "controls.h"
#include "jacquard_presets.h"
#include "reference.h"
#include "app/engdesc.h"
#include "app/presets.h"
#include "app/xbank.h"
#include <stdio.h>
#include <string.h>

static void str(const char *s)
{
    putchar('"');
    for (; *s; ++s) {
        unsigned char c = (unsigned char)*s;
        if (c < 32) printf("\\u%04x", (unsigned)c);
        else { if (c == '"' || c == '\\') putchar('\\'); putchar(c); }
    }
    putchar('"');
}

static const pdesc common[] = {
    [SP_ATK] = {"ATK", PF_TIME, 0, 0}, [SP_DEC] = {"DEC", PF_TIME, 0, 0},
    [SP_SUS] = {"SUS", PF_PCT, 0, 0}, [SP_REL] = {"REL", PF_TIME, 0, 0},
    [SP_TRIM] = {"TRIM", PF_DB, 0, 0},
};

static const char *const tables[] = {
    "Shapes", "Nasal", "Grit", "Vocal", "Spiral", "Fold", "Octaves", "Glass", "Chirp",
};
static const char *const filters[] = {"OFF", "LP12", "LP24", "LADDER"};
static const pdesc jacquard_controls[] = {
    {"TABLE", PF_LIST, 9, tables}, {"SCAN", PF_NUM, 0, 0},
    {"BEND", PF_NUM, 0, 0}, {"RIPPLE", PF_NUM, 0, 0},
    {"CUT", PF_CUT, 0, 0}, {"RES", PF_NUM, 0, 0},
    {"FILTER", PF_LIST, 4, filters}, {"DRIVE", PF_NUM, 0, 0},
};

_Static_assert(VM_POLY == 0 && VM_MONO == 1 && VM_LEGATO == 2 && VM_UNISON == 3,
               "Native voice modes must match the catalog order");
_Static_assert(PR_LAST == 0 && PR_LOW == 1 && PR_HIGH == 2,
               "Native note priorities must match the catalog order");

static void print_voice(const gb_patch *p)
{
    printf(",\"voice\":[%d,%d,%d,%d,%d,%d]", gb_vmode(p->p), p->poly,
           gb_pv(p->p, SP_GLIDE), gb_pv(p->p, SP_GLMODE), gb_prio(p->p), gb_pv(p->p, SP_DETUNE));
}

static void print_sends(int chorus, int delay, int reverb)
{
    printf(",\"sends\":[%d,%d,%d]", chorus, delay, reverb);
}

static void print_routes(const jacquard_recipe *recipe)
{
    printf(",\"routes\":[");
    for (int i = 0, sep = 0; i < JACQUARD_MAX_ROUTES; ++i) {
        const jacquard_route *route = &recipe->routes[i];
        if (!route->id) continue;
        const Modulation *m = &route->source;
        printf("%s[%d,%d,%.6g,%.6g,%.6g,%.6g,%.6g,%.6g,%.6g,%d]", sep++ ? "," : "",
               route->id, m->kind, m->low, m->high, m->period, m->attack, m->decay,
               m->sustain, m->release, m->loop);
    }
    putchar(']');
}

static int print_kit_patch(int index, const gb_dkit *kit)
{
    gb_dsnd pads[16];
    uint8_t packed[XB_KIT_LEN], checked[XB_KIT_LEN], crush;
    for (int pad = 0; pad < 16; ++pad) {
        pads[pad] = gb_dsnds[kit->s[pad]];
        if (pads[pad].note16 >= 128 * 16) {
            fprintf(stderr, "Invalid pitch in kit preset %d, pad %d\n", index, pad);
            return 0;
        }
    }
    xb_kit_pack(pads, kit->crush, packed);
    /* Unpacking normalizes invalid fields; reject rather than export a changed kit. */
    xb_kit_unpack(packed, pads, &crush);
    xb_kit_pack(pads, crush, checked);
    if (memcmp(packed, checked, sizeof packed) != 0) {
        fprintf(stderr, "Invalid packed drum patch for preset %d\n", index);
        return 0;
    }
    printf(",\"patch\":[");
    for (size_t i = 0; i < sizeof packed; ++i) printf("%s%u", i ? "," : "", (unsigned)packed[i]);
    putchar(']');
    return 1;
}

int main(void)
{
    static gb_sound s;
    int nsynth = 0, nkits = 0, njacquard = 0;
    if (gb_npresets + 1 != JACQUARD_FIRST) return 1;
    puts("{\"engines\":[");
    for (int e = 0, sep = 0; e < ENG_N; ++e) {
        if (e == ENG_DRUM) continue;
        if (sep++) puts(",");
        int jacquard = e == ENG_JACQUARD;
        const pdesc *labels = jacquard ? jacquard_controls : gb_edesc[e].p;
        printf("  {\"name\":"); str(jacquard ? "JACQUARD" : gb_edesc[e].name); puts(",\"controls\":[");
        for (int id = 0, csep = 0; id <= SP_TRIM; ++id) {
            gb_pd d = control_range(e, id);
            if (d.min == d.max) continue;
            const pdesc *label = id < SP_ATK ? &labels[id] : &common[id];
            if (!label->name || !label->name[0]) return 1;
            if (csep++) puts(",");
            printf("    {\"id\":%d,\"name\":", id); str(label->name);
            printf(",\"min\":%d,\"max\":%d", d.min, d.max);
            if (label->fmt == PF_LIST) {
                printf(",\"options\":[");
                for (int j = d.min; j <= d.max; ++j) {
                    if (j < 0 || j >= label->n) return 1;
                    if (j != d.min) putchar(',');
                    str(label->ch[j]);
                }
                putchar(']');
            }
            putchar('}');
        }
        puts("\n  ],\"presets\":[");
        int end = jacquard ? JACQUARD_FIRST + JACQUARD_COUNT : gb_npresets + 1;
        for (int i = jacquard ? JACQUARD_FIRST : 0, psep = 0; i < end; ++i) {
            const jacquard_recipe *recipe = jacquard_preset(i);
            int reference = i == gb_npresets;
            if (recipe) {
                ++njacquard;
                jacquard_patch(&s.trk[0].patch, recipe);
            } else if (reference) {
                if (e != ENG_VA) continue;
                reference_patch(&s.trk[0].patch);
            } else {
                if (gb_presets[i].engine != e) continue;
                ++nsynth;
                preset_apply(&s, 0, i);
            }
            const gb_patch *p = &s.trk[0].patch;
            if (psep++) puts(",");
            printf("    {\"id\":%d,\"name\":", i); str(recipe ? recipe->name : reference ? "INIT" : gb_presets[i].name);
            if (reference) printf(",\"reference\":true");
            printf(",\"values\":[");
            for (int id = 0; id <= SP_TRIM; ++id) {
                int value = id < SP_ATK ? gb_ev(p, id) : gb_pv(p->p, id);
                gb_pd d = control_range(e, id);
                if (d.min < d.max && (value < d.min || value > d.max)) return 1;
                printf("%s%d", id ? "," : "", value);
            }
            putchar(']');
            print_voice(p);
            if (recipe) {
                print_sends(recipe->chorus, recipe->delay, recipe->reverb);
                print_routes(recipe);
            } else if (reference) {
                print_sends(0, 0, 0);
            } else {
                print_sends(gb_presets[i].fx[1], gb_presets[i].fx[2], gb_presets[i].fx[3]);
            }
            putchar('}');
        }
        printf("\n  ]}");
    }
    puts("\n],\"kits\":[");
    for (int i = 0; i < gb_npresets; ++i) {
        if (gb_presets[i].engine != ENG_DRUM) continue;
        if (nkits++) puts(",");
        printf("  {\"id\":%d,\"name\":", i); str(gb_presets[i].name);
        /* Kit loads retain track sends; the catalog describes a fresh slot. */
        print_sends(0, 0, 0);
        preset_apply(&s, 0, i);
        int kit = gb_ev(&s.trk[0].patch, 0);
        if (kit >= GB_KIT_SAMPLED && kit < GB_KIT_USR &&
            !print_kit_patch(i, &gb_dkits[kit - GB_KIT_SAMPLED])) return 1;
        putchar('}');
    }
    puts("\n]}");
    return nsynth != 157 || nkits != 37 || njacquard != JACQUARD_COUNT;
}
