// Keep one official Embed. Wait for each loaded player's ready event before autoplay.
export function createSpotifyPlayer(container, onChange, {
  mount = () => document.createElement('div'),
  schedule = setTimeout, cancel = clearTimeout,
} = {}) {
  let api, player, creating = false, ready = false, selected, loaded;
  let continuePlayback = false, pendingPlay = false, waiting = false, timer;
  const state = { available: false, playing: false, status: 'Loading Spotify…', position: 0, duration: 0 };
  const same = (a, b) => a?.id === b?.id && a?.seconds === b?.seconds;
  function publish(status) {
    if (status) state.status = status;
    state.available = Boolean(player && ready && selected);
    onChange({ ...state });
  }
  function stopTimer() { if (timer !== undefined) cancel(timer); timer = undefined; }
  function watch(status, delay) {
    stopTimer();
    timer = schedule(() => {
      timer = undefined; waiting = false;
      publish(status);
    }, delay);
  }
  function requestPlay() {
    if (!ready) { pendingPlay = true; publish('Loading Spotify · play queued…'); return; }
    pendingPlay = false; waiting = true;
    publish('Play requested · waiting for Spotify…');
    watch('Playback not confirmed. Use Open player and press Spotify ▶.', 5000);
    try {
      const result = player.play();
      result?.catch?.(() => { waiting = false; stopTimer(); publish('Start Spotify with Open player, then return to VR.'); });
    } catch {
      waiting = false; stopTimer(); publish('Start Spotify with Open player, then return to VR.');
    }
  }
  function applies(data) {
    // Some Embed versions omit playingURI. Ignore explicit events for another track.
    return ready && selected && same(loaded, selected) &&
      (!data?.playingURI || data.playingURI === `spotify:track:${selected.id}`);
  }
  function confirmed() {
    continuePlayback = true; pendingPlay = waiting = false; state.playing = true; stopTimer();
  }
  function attach(controller) {
    player = controller; creating = false;
    const current = fn => event => { if (player === controller) fn(event?.data || {}); };
    controller.addListener('ready', current(() => {
      ready = true;
      if (!same(loaded, selected)) { sync(); return; }
      publish('Ready · point at Play and release pinch / trigger.');
      stopTimer();
      if (pendingPlay) requestPlay();
    }));
    controller.addListener('playback_started', current(data => {
      if (!applies(data)) return;
      confirmed(); publish('Playing on Spotify');
    }));
    controller.addListener('playback_update', current(data => {
      if (!applies(data)) return;
      if (Number.isFinite(data.position)) state.position = data.position;
      if (Number.isFinite(data.duration)) state.duration = data.duration;
      if (data.isPaused === false && !data.isBuffering) {
        confirmed(); publish('Playing on Spotify');
      } else if (data.isBuffering) {
        state.playing = false; publish('Spotify is buffering…');
      } else if (data.isPaused === true) {
        const ended = state.duration > 0 && state.position >= state.duration - 500;
        if (state.playing && !waiting && !ended) continuePlayback = false;
        state.playing = false;
        if (state.duration > 0 && loaded.seconds * 1000 >= state.duration) {
          stopTimer(); waiting = false;
          publish('Clip shorter than start offset. Set start_seconds to 0.');
        } else if (!waiting) publish(ended ? 'Track ended · press Play to replay.' : 'Paused · press Play to resume.');
      }
    }));
    controller.addListener('error', current(data => {
      waiting = false; stopTimer();
      publish(`Spotify: ${data.message || 'playback error'}. Use Open player.`);
    }));
  }
  function sync() {
    if (!api || creating) return;
    if (!selected) {
      stopTimer(); player?.destroy(); player = null; loaded = null; ready = false;
      state.playing = false; container.replaceChildren(); publish('No Spotify track for this year.'); return;
    }
    if (!player) {
      creating = true; loaded = { ...selected };
      const target = mount(); container.replaceChildren(target);
      publish('Loading Spotify…');
      watch('Spotify did not become ready. Use Open player or reload.', 12000);
      api.createController(target, {
        url: `https://open.spotify.com/track/${selected.id}?t=${selected.seconds}&theme=0`,
        width: '100%', height: 152,
      }, attach);
      return;
    }
    if (!ready || same(loaded, selected)) return;
    loaded = { ...selected }; ready = false; state.playing = false; state.position = state.duration = 0;
    publish('Loading the next Spotify track…');
    watch('Spotify did not become ready. Use Open player or reload.', 12000);
    const load = player.loadEntity || player.loadUri;
    try { load.call(player, `spotify:track:${selected.id}`, false, selected.seconds); }
    catch { stopTimer(); publish('Spotify could not load this track. Use Open player.'); }
  }
  return {
    setApi(value) { api = value; sync(); },
    select(track, seconds) {
      const next = track?.spotify_track_id ? { id: track.spotify_track_id, seconds } : null;
      if (same(next, selected)) return;
      selected = next; pendingPlay = continuePlayback; waiting = false;
      sync();
    },
    toggle() {
      if (!player || !selected) { publish('Spotify is not ready. Use Open player.'); return; }
      if (state.playing || waiting || pendingPlay) {
        continuePlayback = pendingPlay = waiting = false; state.playing = false; stopTimer();
        player.pause(); publish('Paused · press Play to resume.');
      } else {
        continuePlayback = true; requestPlay();
      }
    },
    fail() { publish('Spotify could not load. Use Open player or reload.'); },
    getState() { return { ...state }; },
  };
}
