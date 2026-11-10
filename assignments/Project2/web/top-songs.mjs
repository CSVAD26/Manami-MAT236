// Rank Spotify track IDs by total listening time within each year.
export function getYearlyTopSongs(data) {
  const totals = new Map();
  for (const row of data.listening) {
    if (!data.tracks[row.track_index].spotify_track_id) continue;
    const year = row.month.slice(0, 4);
    if (!totals.has(year)) totals.set(year, new Map());
    const tracks = totals.get(year);
    tracks.set(row.track_index, (tracks.get(row.track_index) || 0) + row.listening_ms);
  }

  const topSongs = new Map();
  for (const [year, tracks] of totals) {
    let topIndex = -1;
    let topDuration = -1;
    for (const [index, duration] of tracks) {
      if (duration > topDuration || (duration === topDuration && index < topIndex)) {
        topIndex = index;
        topDuration = duration;
      }
    }
    topSongs.set(year, { ...data.tracks[topIndex], listening_ms: topDuration });
  }
  return topSongs;
}

export function updateYearPanel(year, track) {
  document.getElementById('song-year').textContent = `${year} / MOST PLAYED`;
  document.getElementById('top-title').textContent = track?.track || 'No track data';
  document.getElementById('top-artist').textContent = track?.artist || '';
  document.getElementById('top-hours').textContent = track
    ? `${(track.listening_ms / 60000).toFixed(1)} min · yearly total` : '';
  const link = document.getElementById('top-link');
  link.hidden = !track;
  if (track) link.href = `https://open.spotify.com/track/${track.spotify_track_id}`;
}
