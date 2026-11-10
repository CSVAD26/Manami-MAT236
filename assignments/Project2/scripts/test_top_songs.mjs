import assert from 'node:assert/strict';
import { getYearlyTopSongs } from '../web/top-songs.mjs';

const data = {
  tracks: [
    { spotify_track_id: 'a', artist: 'Artist A', track: 'Song A' },
    { spotify_track_id: 'b', artist: 'Artist B', track: 'Song B' },
    { spotify_track_id: null, track: 'Unidentified audio' },
  ],
  listening: [
    { month: '2020-01', track_index: 0, listening_ms: 1000 },
    { month: '2020-01', track_index: 1, listening_ms: 3000 },
    { month: '2020-02', track_index: 0, listening_ms: 4000 },
    { month: '2020-02', track_index: 2, listening_ms: 99999 },
    { month: '2021-01', track_index: 2, listening_ms: 1000 },
    { month: '2022-01', track_index: 1, listening_ms: 2000 },
    { month: '2022-02', track_index: 0, listening_ms: 2000 },
  ],
};
const top = getYearlyTopSongs(data);
assert.equal(top.get('2020').spotify_track_id, 'a');
assert.equal(top.get('2020').listening_ms, 5000);
assert.equal(top.has('2021'), false); // No playable Spotify track.
assert.equal(top.get('2022').spotify_track_id, 'a'); // Stable tie-break by track index.
assert.equal(data.tracks[0].listening_ms, undefined); // Input metadata stays unchanged.
console.log('Annual top songs: duration totals, unplayable tracks, ties and unchanged input passed.');
