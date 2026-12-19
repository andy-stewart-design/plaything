/* SPDX-License-Identifier: GPL-3.0-only */
/* factory.json is derived from the GPL-3.0-only SLOOP firmware. */
#define main hostsim_main
#include "hostsim.c"
#undef main

static void json_string(const char *s)
{
    putchar('"');
    for (; *s; s++) {
        unsigned char c = (unsigned char)*s;
        if (c == '"' || c == '\\')
            putchar('\\');
        if (c < 32)
            printf("\\u%04x", (unsigned)c);
        else
            putchar(c);
    }
    putchar('"');
}

static void print_control(unsigned id, const param_desc_t *d)
{
    printf("    {\"id\":%u,\"label\":", id);
    json_string(d->label);
    printf(",\"min\":%d,\"max\":%d", d->min, d->max);
    if (d->fmt == F_ENUM || (d->fmt == F_INT && d->names)) {
        int first = d->fmt == F_ENUM ? d->min : 0;
        fputs(",\"options\":[", stdout);
        for (int i = first; d->fmt == F_ENUM ? i <= d->max : d->names[i] != NULL; i++) {
            if (i != first)
                putchar(',');
            json_string(d->names[i]);
        }
        putchar(']');
    }
    putchar('}');
}

/* LOFI, PHYS and NOISE rename controls based on one of the first two
 * selectors. Ask the firmware for those overrides rather than duplicating
 * its mode tables in the browser. */
static void print_variants(const engine_t *engine)
{
    int first = 1;
    if (!engine->desc) return;
    track_t *t = &trk[0];
    for (unsigned key = P_E0; key <= P_E1; key++) {
        const param_desc_t *selector = &engine->edit[key - P_E0];
        if (selector->fmt != F_ENUM) continue;
        t->p[P_E0] = t->p[P_E1] = 0;
        for (int value = selector->min; value <= selector->max; value++) {
            t->p[key] = value;
            for (unsigned id = P_E0; id <= P_E7; id++) {
                const param_desc_t *d = engine->desc(t, id - P_E0);
                if (!d) continue;
                if (!first) puts(",");
                first = 0;
                printf("    {\"key\":%u,\"value\":%d,\"control\":", key, value);
                print_control(id, d);
                putchar('}');
            }
        }
    }
}

int main(void)
{
    puts("{\"engines\":[");
    for (unsigned e = 0; e < NENGINES; e++) {
        const engine_t *engine = ENGINES[e];
        fputs("  {\"name\":", stdout);
        json_string(engine->name);
        puts(",\"controls\":[");
        for (unsigned id = P_E0; id <= P_E7; id++) {
            print_control(id, &engine->edit[id - P_E0]);
            puts(id == P_E7 ? "" : ",");
        }
        printf("  ],\"variants\":[");
        print_variants(engine);
        puts("],\"presets\":[");
        for (unsigned pi = 0; pi < engine->npresets; pi++) {
            host_tracks_init();
            host_preset(&trk[0], e, pi);
            fputs("    {\"name\":", stdout);
            json_string(engine->presets[pi].name);
            fputs(",\"p\":[", stdout);
            for (unsigned id = 0; id < P_COUNT; id++)
                printf("%s%d", id ? "," : "", trk[0].p[id]);
            puts(pi + 1 == engine->npresets ? "]}" : "]},");
        }
        puts(e + 1 == NENGINES ? "  ]}" : "  ]},");
    }
    puts("],\"fm6\":[");
    for (unsigned i = 0; i < FM6_NFACTORY; i++) {
        fputs("  [", stdout);
        for (unsigned j = 0; j < FM6_PACKED; j++)
            printf("%s%u", j ? "," : "", (unsigned)FM6_FACTORY[i][j]);
        puts(i + 1 == FM6_NFACTORY ? "]" : "],");
    }
    puts("]}");
    return fflush(stdout) == EOF || ferror(stdout);
}
