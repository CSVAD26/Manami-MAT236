import assert from 'node:assert/strict';
import { summarizeMusic } from '../web/music-insights.mjs';
const data = {
  tracks: [
    { spotify_track_id: 'a', track: 'A', valence: 0, energy: 1 },
    { spotify_track_id: 'b', track: 'B', valence: 1, energy: 0 },
    { spotify_track_id: null, track: null, valence: null, energy: null },
  ],
  listening: [
    { month: '2020-01', track_index: 0, listening_ms: 1000 },
    { month: '2020-01', track_index: 1, listening_ms: 3000 },
    { month: '2020-01', track_index: 2, listening_ms: 1000 },
    { month: '2020-02', track_index: 0, listening_ms: 4000 },
    { month: '2021-01', track_index: 2, listening_ms: 1000 },
  ],
};
const { monthly, yearly } = summarizeMusic(data);
assert.equal(monthly.get('2020-01').valence, .75);
assert.equal(monthly.get('2020-01').energy, .25);
assert.ok(Math.abs(monthly.get('2020-01').combined - Math.sqrt(.75 ** 2 + .25 ** 2)) < 1e-12);
assert.equal(yearly.get('2021').combined, null);
assert.equal(monthly.get('2020-01').covered / monthly.get('2020-01').ms, .8);
assert.equal(monthly.get('2020-01').top.spotify_track_id, 'b');
assert.equal(monthly.get('2020-01').top.listening_ms, 3000);
assert.equal(monthly.get('2020-02').top.spotify_track_id, 'a');
assert.equal(yearly.get('2020').top.spotify_track_id, 'a');
assert.equal(yearly.get('2020').top.listening_ms, 5000);
assert.equal(yearly.get('2021').valence, null);
assert.equal(yearly.get('2021').energy, null);
assert.equal(yearly.get('2021').top, null);
const partial = summarizeMusic({
  tracks: [{ spotify_track_id: 'p', valence: 1, energy: null }],
  listening: [{ month: '2022-01', track_index: 0, listening_ms: 10000 }],
});
assert.equal(partial.monthly.get('2022-01').combined, null);
assert.equal(partial.monthly.get('2022-01').valence, 1);
for (const [v, e, expected] of [[0, 0, 0], [1, 0, 1], [0, 1, 1], [1, 1, Math.SQRT2]]) {
  const edge = summarizeMusic({
    tracks: [{ spotify_track_id: 'edge', valence: v, energy: e }],
    listening: [{ month: '2022-02', track_index: 0, listening_ms: 1000 }],
  });
  assert.equal(edge.monthly.get('2022-02').combined, expected);
}
console.log('Music summaries: duration weighting, annual ranking, zero and missing values passed.');
