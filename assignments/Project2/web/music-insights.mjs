// Weight features by listening duration, ignoring missing values (zero is valid).
export function summarizeMusic(data) {
  const monthly = new Map(), yearly = new Map();
  function add(map, key, row, track) {
    if (!map.has(key)) map.set(key, { ms: 0, covered: 0, jointV: 0, jointE: 0, v: 0, e: 0, vw: 0, ew: 0, tracks: new Map() });
    const b = map.get(key), ms = row.listening_ms;
    b.ms += ms;
    const valid = value => Number.isFinite(value) && value >= 0 && value <= 1;
    if (valid(track.valence)) { b.v += track.valence * ms; b.vw += ms; }
    if (valid(track.energy)) { b.e += track.energy * ms; b.ew += ms; }
    if (valid(track.valence) && valid(track.energy)) {
      b.covered += ms;
      b.jointV += track.valence * ms;
      b.jointE += track.energy * ms;
    }
    if (track.spotify_track_id) b.tracks.set(row.track_index, (b.tracks.get(row.track_index) || 0) + ms);
  }
  for (const row of data.listening) {
    add(monthly, row.month, row, data.tracks[row.track_index]);
    add(yearly, row.month.slice(0, 4), row, data.tracks[row.track_index]);
  }
  for (const map of [monthly, yearly]) for (const b of map.values()) {
    // Distance of the monthly mean point from (0, 0), not mean track distances.
    b.combined = b.covered ? Math.hypot(b.jointV / b.covered, b.jointE / b.covered) : null;
    b.valence = b.vw ? b.v / b.vw : null;
    b.energy = b.ew ? b.e / b.ew : null;
    const top = [...b.tracks].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    b.top = top ? { ...data.tracks[top[0]], listening_ms: top[1] } : null;
  }
  return { monthly, yearly };
}

export function updateYearPanel(year, stats) {
  const $ = id => document.getElementById(id);
  $('song-year').textContent = `${year} / MOST PLAYED`;
  $('top-title').textContent = stats?.top?.track || 'No track data';
  $('top-artist').textContent = stats?.top?.artist || '';
  $('top-hours').textContent = stats?.top ? `${(stats.top.listening_ms / 60000).toFixed(1)} min · yearly total` : '';
  $('top-link').hidden = !stats?.top;
  if (stats?.top) $('top-link').href = `https://open.spotify.com/track/${stats.top.spotify_track_id}`;

}
