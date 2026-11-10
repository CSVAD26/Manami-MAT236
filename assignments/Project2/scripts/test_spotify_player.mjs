import assert from 'node:assert/strict';
import { createSpotifyPlayer } from '../web/spotify-player.mjs';

const calls = [], handlers = {}, timers = new Map();
let nextTimer = 0, state;
const player = {
  addListener(name, handler) { handlers[name] = handler; },
  loadEntity(...args) { calls.push(['load', ...args]); },
  play() { calls.push(['play']); }, pause() { calls.push(['pause']); },
  destroy() { calls.push(['destroy']); },
};
const music = createSpotifyPlayer({ replaceChildren() {} }, next => { state = next; }, {
  mount: () => ({}), schedule(fn) { const id = ++nextTimer; timers.set(id, fn); return id; },
  cancel(id) { timers.delete(id); },
});
const track = id => ({ spotify_track_id: id });
const emit = (name, data = {}) => handlers[name]({ data });
music.select(track('a'), 30);
music.setApi({ createController(target, options, callback) {
  assert.ok(options.url.includes('/a?t=30'));
  callback(player);
} });
assert.equal(state.available, false);
emit('ready'); assert.equal(state.available, true);
assert.equal(calls.length, 0); // No second iframe navigation after initial ready.

// Support Embed versions that confirm playback only through playback_update.
emit('playback_update', { isPaused: false, isBuffering: false, position: 30000, duration: 180000 });
assert.equal(state.playing, true);
const beforeSameTrack = calls.length;
music.select(track('a'), 30);
assert.equal(calls.length, beforeSameTrack); // Same song across years keeps playing without a reload.
assert.equal(state.playing, true);
music.select(track('b'), 75);
assert.deepEqual(calls.at(-1), ['load', 'spotify:track:b', false, 75]);
assert.equal(calls.filter(c => c[0] === 'play').length, 0); // Must wait for new ready.
emit('playback_started', { playingURI: 'spotify:track:a' });
assert.equal(state.playing, false); // Old track events cannot confirm the new one.
emit('ready'); assert.deepEqual(calls.at(-1), ['play']);
const count = calls.length; emit('ready'); assert.equal(calls.length, count);
emit('playback_update', { playingURI: 'spotify:track:b', isPaused: false, isBuffering: false });
assert.equal(state.playing, true); assert.equal(timers.size, 0);

// Explicit pause cancels continuation into the next year.
music.toggle(); assert.deepEqual(calls.at(-1), ['pause']);
music.select(track('c'), 0); emit('ready');
assert.deepEqual(calls.at(-1), ['load', 'spotify:track:c', false, 0]);
music.toggle(); assert.deepEqual(calls.at(-1), ['play']);
const timeout = [...timers.values()][0]; timers.clear(); timeout();
assert.equal(state.playing, false); assert.match(state.status, /not confirmed/);
// A timeout must leave Play usable, even while continuation is still requested.
music.toggle(); assert.deepEqual(calls.at(-1), ['play']);
emit('playback_update', { isPaused: false, position: 180000, duration: 180000 });
emit('playback_update', { isPaused: true, position: 180000, duration: 180000 });
assert.equal(state.playing, false);
music.toggle(); assert.deepEqual(calls.at(-1), ['play']); // Replay after natural end.


// Rapid scrubbing skips stale loads and plays only the latest selected track.
music.select(track('d'), 30); music.select(track('e'), 40);
emit('ready'); assert.deepEqual(calls.at(-1), ['load', 'spotify:track:e', false, 40]);
const beforeReady = calls.length; emit('ready');
assert.equal(calls.length, beforeReady + 1); assert.deepEqual(calls.at(-1), ['play']);
emit('playback_started', { playingURI: 'spotify:track:d' }); assert.equal(state.playing, false);
emit('playback_started', { playingURI: 'spotify:track:e' }); assert.equal(state.playing, true);

music.select(track('f'), 30); emit('ready');
emit('playback_update', { isPaused: true, duration: 29000, position: 29000 });
assert.match(state.status, /shorter than start offset/);
assert.equal(timers.size, 0);
emit('error', { message: 'Playback unavailable' }); assert.match(state.status, /Playback unavailable/);
music.select(null, 30); assert.equal(state.available, false);
assert.deepEqual(calls.at(-1), ['destroy']);
emit('playback_started', {}); assert.equal(state.playing, false);
console.log('Spotify: initial offset, ready-before-play, update-only confirmation, stale events, explicit pause, timeout, rapid seeks and short-preview diagnosis passed.');
