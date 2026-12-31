#!/usr/bin/env python3
"""Build an isolated instrumented browser reactor; never changes vendor files."""
import importlib.util, json, os, pathlib, subprocess, sys, tempfile
root = pathlib.Path(__file__).resolve().parents[3]
vendor = root / 'vendor/sloop3-fm1'
spec = importlib.util.spec_from_file_location('browser_build', vendor / 'browser/build.py')
b = importlib.util.module_from_spec(spec); spec.loader.exec_module(b)
out = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else pathlib.Path('/tmp/sloop-full-diagnostic.wasm')
with tempfile.TemporaryDirectory() as d:
    tmp = pathlib.Path(d); b.sample_include(tmp)
    source = (vendor / 'engine/sound.c').read_text()
    def inject(old, new):
        global source
        assert source.count(old) == 1, old
        source = source.replace(old, new)
    inject('GB_HOT void snd_mix(gb_sound *s, gb_bus *b, const gb_bus *other, int32_t *out)',
           'static float diagnostic[6 * GB_BLOCK];\nfloat *diagnostic_taps(void) { return diagnostic; }\nGB_HOT void snd_mix(gb_sound *s, gb_bus *b, const gb_bus *other, int32_t *out)')
    inject('    float (*trk_l)[GB_BLOCK] = b->l, (*trk_r)[GB_BLOCK] = b->r;',
           '    for (int n = 0; n < GB_BLOCK; n++) { diagnostic[n] = (live & 1) ? b->l[0][n] : 0; diagnostic[GB_BLOCK+n] = (live & 1) ? b->r[0][n] : 0; diagnostic[2*GB_BLOCK+n] = diagnostic[3*GB_BLOCK+n] = 0; }\n    float (*trk_l)[GB_BLOCK] = b->l, (*trk_r)[GB_BLOCK] = b->r;')
    inject('            { float pk = gb_maxf(gb_absf(tl[0])', '            if (t == 0) for (int n = 0; n < GB_BLOCK; n++) { diagnostic[2*GB_BLOCK+n] = tl[n]; diagnostic[3*GB_BLOCK+n] = tr[n]; }\n            { float pk = gb_maxf(gb_absf(tl[0])')
    inject('    sm_end(&s->master, sm);', '    for (int n = 0; n < GB_BLOCK; n++) { diagnostic[4*GB_BLOCK+n] = ml[n]; diagnostic[5*GB_BLOCK+n] = mr[n]; }\n    sm_end(&s->master, sm);')
    sound = tmp / 'sound.c'; sound.write_text(source)
    adapter = tmp / 'adapter.c'
    adapter.write_text((vendor / 'browser/adapter.c').read_text() + '''
gb_patch *diagnostic_patch(void) { return &sound.trk[0].patch; }
int diagnostic_count(void) { return gb_npresets; }
int diagnostic_engine(int i) { return gb_presets[i].engine; }
int diagnostic_va(void) { return ENG_VA; }
const char *diagnostic_name(int i) { return gb_presets[i].name; }
int diagnostic_kind(int i) { return gb_presets[i].kind; }
int diagnostic_trans(int i) { return preset_trans(i); }
const uint8_t *diagnostic_arp(int i) { return gb_presets[i].arp; }
float *diagnostic_state(void) {
    static float d[22]; gb_track *t = &sound.trk[0];
    d[0]=sound.master.cur; d[1]=sound.master.tgt; d[2]=sound.mix_gain;
    d[3]=t->level.cur; d[4]=t->level.tgt; d[5]=t->pan.cur; d[6]=t->pan.tgt;
    d[7]=t->send_dly.cur; d[8]=t->send_dly.tgt; d[9]=t->send_rev.cur; d[10]=t->send_rev.tgt;
    d[11]=t->send_cho.cur; d[12]=t->send_cho.tgt; d[13]=sound.dly_time.cur; d[14]=sound.dly_time.tgt;
    d[15]=sound.dly_fb; d[16]=sound.dly_damp; d[17]=sound.rev_fb; d[18]=sound.rev_damp;
    d[19]=sound.cho_depth; d[20]=sound.cho_rate; d[21]=sound.cho_ph; return d;
}
''')
    sources = [sound if x == vendor / 'engine/sound.c' else x for x in b.sources()]
    subprocess.run([os.environ.get('EMCC', 'emcc'), *map(str,b.CFLAGS), '-I', str(vendor / 'engine'), '-I', str(tmp), *map(str,sources), str(vendor/'seq/seq.c'), str(adapter), '-I', str(vendor/'browser'), '--no-entry', '-sSTANDALONE_WASM=1', '-sFILESYSTEM=0', '-sALLOW_MEMORY_GROWTH=0', '-sINITIAL_MEMORY=1048576', '-sSUPPORT_LONGJMP=0', '-sBINARYEN_EXTRA_PASSES=--remove-exports=__indirect_function_table', '-sEXPORTED_FUNCTIONS='+json.dumps(['_'+e for e in b.EXPORTS+['diagnostic_taps','diagnostic_state','diagnostic_patch','diagnostic_count','diagnostic_engine','diagnostic_va','diagnostic_name','diagnostic_kind','diagnostic_trans','diagnostic_arp']]), '-lm', '-o', str(out)], check=True)
print(out)
