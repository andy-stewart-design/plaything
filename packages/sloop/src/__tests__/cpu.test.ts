import assert from "node:assert/strict";
import test from "node:test";
import { RenderLoad } from "../../assets/preview-worklet.js";

test("load uses actual audio time, not a mean of variable-sized quantum percentages", () => {
  const meter = new RenderLoad(48000, false);
  // 50 ms at 20%, 100 ms at budget, 100 ms over budget.
  assert.equal(meter.record(2400, 10), undefined);
  assert.equal(meter.record(4800, 100), undefined);
  assert.deepEqual(meter.record(4800, 110), {
    average: 88,
    peak: 110,
    overruns: 1,
    coarse: false,
  });
  assert.deepEqual(meter.record(12000, 25), {
    average: 10,
    peak: 10,
    overruns: 1,
    coarse: false,
  });
});

test("millisecond timing excludes ambiguous overruns and ignores wall-clock jumps", () => {
  const meter = new RenderLoad(44100, true);
  meter.record(128, -1);
  meter.record(128, 10000);
  // 128 frames take 2.90 ms. A 3 ms reading can be on time; 4 ms cannot.
  meter.record(128, 3);
  meter.record(128, 4);
  // Five 18-quantum buckets. The busiest costs 7 ms out of ~52 ms.
  for (let i = 2; i < 89; i++) assert.equal(meter.record(128, 0), undefined);
  const report = meter.record(128, 0);
  assert(report?.coarse);
  assert.equal(report.overruns, 1);
  assert.equal(Math.round(report.peak), 13);
  assert.equal(Math.round(report.average), 3);
});
