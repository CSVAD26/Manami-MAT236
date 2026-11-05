import assert from 'node:assert/strict';
import { colorForTrack } from '../visualization/color-map.mjs';

// Recover OKLab L independently from the returned linear RGB values.
function measuredLightness([r, g, b]) {
  const l = Math.cbrt(0.4122214708*r + 0.5363325363*g + 0.0514459929*b);
  const m = Math.cbrt(0.2119034982*r + 0.6806995451*g + 0.1073969566*b);
  const s = Math.cbrt(0.0883024619*r + 0.2817188376*g + 0.6299787005*b);
  return 0.2104542553*l + 0.793617785*m - 0.0040720468*s;
}
for (let x = 0; x <= 100; x++) {
  let previous = -Infinity;
  for (let y = 0; y <= 100; y++) {
    const value = colorForTrack({ valence: x/100, energy: y/100 });
    assert.equal(value.missingFeatures, false);
    assert.ok(value.srgb.every(c => c >= 0 && c <= 1));
    const measured = measuredLightness(value.linearRgb);
    assert.ok(Math.abs(measured - value.lightness) < 1e-6);
    assert.ok(measured > previous);
    previous = measured;
  }
}
for (const missing of [null, undefined, '', NaN, Infinity, -0.1, 1.1]) {
  assert.equal(colorForTrack({ valence: missing, energy: .5 }).missingFeatures, true);
  assert.equal(colorForTrack({ valence: .5, energy: missing }).missingFeatures, true);
}
assert.equal(colorForTrack({ valence: 0, energy: 0 }).missingFeatures, false);
assert.equal(colorForTrack({ valence: 1, energy: 1 }).hue, 75);
assert.ok(Math.abs(colorForTrack({ valence: 0, energy: 1 }).lightness - .72) < 1e-12);
assert.ok(Math.abs(colorForTrack({ valence: 1, energy: 1 }).lightness - .80) < 1e-12);
assert.ok(colorForTrack({ valence: 0, energy: 1 }).lightness
  - colorForTrack({ valence: 0, energy: 0 }).lightness > .44);
// Color has no bin boundaries, including at interpolation anchors.
for (const v of [.40, .50, .60]) {
  const a = colorForTrack({ valence: v-1e-7, energy: .5 });
  const b = colorForTrack({ valence: v+1e-7, energy: .5 });
  assert.ok(Math.max(...a.srgb.map((c,i) => Math.abs(c-b.srgb[i]))) < 1e-5);
}
assert.ok(colorForTrack({ valence: .4, energy: .7 }).hue < 270);
assert.ok(colorForTrack({ valence: .6, energy: .7 }).hue < 30);
console.log('Color map: 10,201 gamut/lightness samples, continuous anchors, zero and missing-value checks passed.');
