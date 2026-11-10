// One official Embed. Playback intent survives a track change; readiness does not.
export function createSpotifyPlayer(container, onChange, {
  mount = () => document.createElement('div'),
  schedule = setTimeout, cancel = clearTimeout,
} = {}) {
  let api, player, selected, loaded, timer;
  let creating = false, ready = false, wantPlayback = false;
  let phase = 'loading';
  const state = { available: false, playing: false, status: 'Loading Spotify…', position: 0, duration: 0 };
  const same = (a, b) => a?.id === b?.id && a?.seconds === b?.seconds;

  function publish(status) {
    state.status = status;
    state.available = Boolean(player && ready && selected);
    state.playing = phase === 'playing';
    onChange({ ...state });
  }
  function stopTimer() { cancel(timer); timer = undefined; }
  function watch(status, delay) {
    stopTimer();
    timer = schedule(() => {
      timer = undefined;
      if (phase === 'starting') phase = 'paused';
      publish(status);
    }, delay);
  }
  function playFailed() {
    stopTimer(); phase = 'paused';
    publish('Start Spotify with Open player, then return to VR.');
  }
  function play() {
    if (!ready) { publish('Loading Spotify · play queued…'); return; }
    phase = 'starting';
    publish('Play requested · waiting for Spotify…');
    watch('Playback not confirmed. Use Open player and press Spotify ▶.', 5000);
    try { player.play()?.catch?.(playFailed); }
    catch { playFailed(); }
  }
  function playing() {
    stopTimer(); wantPlayback = true; phase = 'playing';
    publish('Playing on Spotify');
  }
  function update(data) {
    if (Number.isFinite(data.position)) state.position = data.position;
    if (Number.isFinite(data.duration)) state.duration = data.duration;
    if (data.isPaused === false && !data.isBuffering) { playing(); return; }
    if (data.isBuffering) {
      if (phase !== 'starting') phase = 'buffering';
      publish('Spotify is buffering…');
      return;
    }
    if (data.isPaused !== true) return;
    const ended = state.duration > 0 && state.position >= state.duration - 500;
    if (phase === 'playing' && !ended) wantPlayback = false;
    if (state.duration > 0 && loaded.seconds * 1000 >= state.duration) {
      stopTimer(); phase = 'paused';
      publish('Clip shorter than start offset. Set start_seconds to 0.');
    } else if (phase !== 'starting') {
      phase = 'paused';
      publish(ended ? 'Track ended · press Play to replay.' : 'Paused · press Play to resume.');
    }
  }
  function attach(controller) {
    player = controller; creating = false;
    const listen = (name, handler, needsTrack = true) => controller.addListener(name, event => {
      const data = event?.data || {};
      if (player !== controller) return;
      // Some Embed versions omit playingURI; reject explicit events for another track.
      if (needsTrack && (!ready || !selected || !same(loaded, selected) ||
          (data.playingURI && data.playingURI !== `spotify:track:${selected.id}`))) return;
      handler(data);
    });
    listen('ready', () => {
      if (ready) return;
      ready = true;
      if (!same(loaded, selected)) { sync(); return; }
      stopTimer(); phase = 'ready';
      publish('Ready · press ▶ in the Spotify player.');
      if (wantPlayback) play();
    }, false);
    listen('playback_started', playing);
    listen('playback_update', update);
    listen('error', data => {
      stopTimer(); phase = 'error';
      publish(`Spotify: ${data.message || 'playback error'}. Use Open player.`);
    }, false);
  }
  function sync() {
    if (!api || creating) return;
    if (!selected) {
      stopTimer(); player?.destroy(); player = null; loaded = null; ready = false; phase = 'paused';
      container.replaceChildren(); publish('No Spotify track for this year.'); return;
    }
    if (player && (!ready || same(loaded, selected))) return;
    loaded = { ...selected }; ready = false; phase = 'loading';
    state.position = state.duration = 0;
    publish('Loading Spotify…');
    watch('Spotify did not become ready. Use Open player or reload.', 12000);
    if (!player) {
      creating = true;
      const target = mount(); container.replaceChildren(target);
      api.createController(target, {
        url: `https://open.spotify.com/track/${loaded.id}?t=${loaded.seconds}&theme=0`,
        width: '100%', height: 152,
      }, attach);
    } else {
      try { (player.loadEntity || player.loadUri).call(player, `spotify:track:${loaded.id}`, false, loaded.seconds); }
      catch { stopTimer(); publish('Spotify could not load this track. Use Open player.'); }
    }
  }
  return {
    setApi(value) { api = value; sync(); },
    select(track, seconds) {
      const next = track?.spotify_track_id ? { id: track.spotify_track_id, seconds } : null;
      if (same(next, selected)) return;
      selected = next; sync();
    },
    toggle() {
      if (!player || !selected) { publish('Spotify is not ready. Use Open player.'); return; }
      if (phase === 'playing' || phase === 'starting' || (!ready && wantPlayback)) {
        wantPlayback = false; phase = 'paused'; stopTimer();
        player.pause(); publish('Paused · press Play to resume.');
      } else { wantPlayback = true; play(); }
    },
    fail() { publish('Spotify could not load. Use Open player or reload.'); },
    getState() { return { ...state }; },
  };
}
