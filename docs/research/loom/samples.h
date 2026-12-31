/* Empty factory row metadata only. No media generated or loaded. */
#define SMP_NFACT SMP_NFROWS
#define SMP_FACT_NSET SMP_BREAK
#define SMP_FACT_BREAK SMP_BREAK
#define SMP_FACT_NBREAK SMP_NBREAK
#define SMP_FACT_NEXTRA (SMP_NFENT - SMP_BREAK)
#define SMP_FACT_TEXTURE SMP_TEXTURE
NAMES_H(SMP_FACT_NAME, SMP_NFACT, "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "");
static const struct { uint32_t adp, ck, n, ls, le; uint8_t root, bars; uint16_t rate; } SMP_FACT[SMP_NFACT] = {{0}};
