// Renderer-independent song identity, filtering and daily listening events.
export function seededRandom(index, salt) {
  let h = Math.imul(index + 1, 0x45d9f3b) ^ salt;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const listeningDotSize = ms => .0015 + .0015 * Math.log1p(ms / 3600000);

export function songScatter(track, index) {
  const rawX = Number.isFinite(track.valence) ? track.valence * 2 - 1 : seededRandom(index, 11) * 2 - 1;
  const x = Math.max(-.99, Math.min(.99, rawX + (seededRandom(index, 23) - .5) * .08));
  const section = Math.sqrt(1 - x * x) * Math.sqrt(seededRandom(index, 41));
  const angle = seededRandom(index, 43) * Math.PI * 2;
  return { x, y: Math.cos(angle) * section, z: Math.sin(angle) * section };
}

export function buildDailySongs(data, cityPoints, minimumMs = 30000) {
  const normalize = value => (value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const keys = data.tracks.map((track, index) => {
    const artist = normalize(track.artist), title = normalize(track.track);
    return artist && title ? JSON.stringify([artist, title]) : `id:${track.spotify_track_id || index}`;
  });
  const periods = new Map(data.locations.map(p => [p.period_id, p]));
  const representatives = new Map(), totals = new Map(), slots = new Map(), daily = new Map();
  const coverage = track => [track.valence, track.energy, track.danceability].filter(Number.isFinite).length;
  data.tracks.forEach((track, i) => {
    if (!representatives.has(keys[i]) || coverage(track) > coverage(representatives.get(keys[i]))) representatives.set(keys[i], track);
  });
  const mapped = data.daily_listening.filter(row => cityPoints[periods.get(row.period_id)?.city] && row.listening_ms > 0);
  for (const row of mapped) totals.set(keys[row.track_index], (totals.get(keys[row.track_index]) || 0) + row.listening_ms);
  const songs = [];
  for (const row of mapped) {
    const identity = keys[row.track_index];
    if (totals.get(identity) < minimumMs) continue;
    const city = periods.get(row.period_id).city;
    const key = JSON.stringify([city, identity]);
    if (!slots.has(key)) {
      slots.set(key, songs.length);
      songs.push({ city, track: representatives.get(identity), index: row.track_index });
    }
    const slot = slots.get(key), dayKey = `${row.date}:${slot}`;
    if (!daily.has(dayKey)) daily.set(dayKey, { date: row.date, slot, ms: 0 });
    daily.get(dayKey).ms += row.listening_ms;
  }
  const events = [...daily.values()].sort((a, b) => a.date.localeCompare(b.date) || a.slot - b.slot);
  return { songs, events };
}
