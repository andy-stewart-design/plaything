/* SPDX-License-Identifier: GPL-3.0-only */
#include "controls.h"
#include "reference.h"
#include "app/engdesc.h"
#include "app/presets.h"
#include <stdio.h>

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

int main(void)
{
    static gb_sound s;
    int nsynth = 0, nkits = 0;
    puts("{\"engines\":[");
    for (int e = 0, sep = 0; e < ENG_N; ++e) {
        if (e == ENG_DRUM) continue;
        if (sep++) puts(",");
        printf("  {\"name\":"); str(gb_edesc[e].name); puts(",\"controls\":[");
        for (int id = 0, csep = 0; id <= SP_TRIM; ++id) {
            gb_pd d = control_range(e, id);
            if (d.min == d.max) continue;
            const pdesc *label = id < SP_ATK ? &gb_edesc[e].p[id] : &common[id];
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
        for (int i = 0, psep = 0; i <= gb_npresets; ++i) {
            int reference = i == gb_npresets;
            if (reference) {
                if (e != ENG_VA) continue;
                reference_patch(&s.trk[0].patch);
            } else {
                if (gb_presets[i].engine != e) continue;
                ++nsynth;
                preset_apply(&s, 0, i);
            }
            const gb_patch *p = &s.trk[0].patch;
            if (psep++) puts(",");
            printf("    {\"id\":%d,\"name\":", i); str(reference ? "INIT" : gb_presets[i].name);
            if (reference) printf(",\"reference\":true");
            printf(",\"values\":[");
            for (int id = 0; id <= SP_TRIM; ++id) {
                int value = id < SP_ATK ? gb_ev(p, id) : gb_pv(p->p, id);
                gb_pd d = control_range(e, id);
                if (d.min < d.max && (value < d.min || value > d.max)) return 1;
                printf("%s%d", id ? "," : "", value);
            }
            printf("]}");
        }
        printf("\n  ]}");
    }
    puts("\n],\"kits\":[");
    for (int i = 0; i < gb_npresets; ++i) {
        if (gb_presets[i].engine != ENG_DRUM) continue;
        if (nkits++) puts(",");
        printf("  {\"id\":%d,\"name\":", i); str(gb_presets[i].name); putchar('}');
    }
    puts("\n]}");
    return nsynth != 157 || nkits != 37;
}
