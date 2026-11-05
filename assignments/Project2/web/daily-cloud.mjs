import * as THREE from './vendor/three.module.js';

// Fixed noise keeps settled songs in the same place when seeking through time.
function random(index, salt) {
  let h = Math.imul(index + 1, 0x45d9f3b) ^ salt;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// A logarithm keeps growth visible without a hard stop or huge favorite songs.
const sizeFor = ms => .0015 + .0015 * Math.log1p(ms / 3600000);

// Keep remixes/edits separate; only normalize spelling format, not the title itself.
const normalize = value => (value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
function songKey(track, index) {
  const artist = normalize(track.artist), title = normalize(track.track);
  return artist && title ? JSON.stringify([artist, title]) : `id:${track.spotify_track_id || index}`;
}

export function createDailyCloud(data, cityPoints, radius, glow, minimumListeningMs = 30000, layout = null) {
  const group = new THREE.Group(), entries = [], slots = new Map(), events = [];
  const periods = new Map(data.locations.map(p => [p.period_id, p]));
  const up = new THREE.Vector3(0, 1, 0);
  const daily = new Map();
  const keys = data.tracks.map(songKey), representatives = new Map();
  const coverage = track => [track.valence, track.energy, track.danceability].filter(Number.isFinite).length;
  data.tracks.forEach((track, i) => {
    const previous = representatives.get(keys[i]);
    if (!previous || coverage(track) > coverage(previous)) representatives.set(keys[i], track);
  });
  // Filter by the full history total of a song, across all mapped cities and IDs.
  const songTotals = new Map();
  for (const row of data.daily_listening) {
    const city = periods.get(row.period_id)?.city;
    if (!cityPoints[city] || row.listening_ms <= 0) continue;
    const key = keys[row.track_index];
    songTotals.set(key, (songTotals.get(key) || 0) + row.listening_ms);
  }
  for (const row of data.daily_listening) {
    const city = periods.get(row.period_id)?.city, point = cityPoints[city];
    if (!point || row.listening_ms <= 0 || songTotals.get(keys[row.track_index]) < minimumListeningMs) continue;
    const key = JSON.stringify([city, keys[row.track_index]]);
    if (!slots.has(key)) {
      const track = representatives.get(keys[row.track_index]);
      const lat = THREE.MathUtils.degToRad(point[0]), lon = THREE.MathUtils.degToRad(point[1]);
      const normal = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon));
      const east = new THREE.Vector3().crossVectors(up, normal).normalize();
      const north = new THREE.Vector3().crossVectors(normal, east).normalize();
      const i = row.track_index;
      // Valence runs left-to-right through a filled 3D sphere, not a thin shell.
      // Random depth is decorative; energy remains encoded by the existing color map.
      const rawX = Number.isFinite(track.valence) ? track.valence * 2 - 1 : random(i, 11) * 2 - 1;
      const x = THREE.MathUtils.clamp(rawX + (random(i, 23) - .5) * .08, -.99, .99);
      const section = Math.sqrt(1 - x * x) * Math.sqrt(random(i, 41));
      const angle = random(i, 43) * Math.PI * 2;
      let position = normal.clone().multiplyScalar(radius + .16)
        .addScaledVector(east, x * .13)
        .addScaledVector(north, Math.cos(angle) * section * .13)
        .addScaledVector(normal, Math.sin(angle) * section * .13);
      let arrivalTarget = null;
      if (layout) {
        const basis = layout.basis(point[0], point[1]);
        normal.copy(basis.normal); east.copy(basis.east); north.copy(basis.north);
        position = basis.position.clone().addScaledVector(normal, .35 + Math.sin(angle) * section * .22)
          .addScaledVector(east, x * .28).addScaledVector(north, Math.cos(angle) * section * .28);
        if (layout.converge) arrivalTarget = basis.position.clone().addScaledVector(normal, .6);
      }
      slots.set(key, entries.length);
      entries.push({ position, arrivalTarget, normal, east, north, color: new THREE.Color(track.color), ms: 0 });
    }
    // Multiple connection countries on the same day still make one city/song arrival.
    const slot = slots.get(key), eventKey = `${row.date}:${slot}`;
    if (!daily.has(eventKey)) daily.set(eventKey, { date: row.date, slot, ms: 0 });
    daily.get(eventKey).ms += row.listening_ms;
  }
  events.push(...daily.values()); events.sort((a, b) => a.date.localeCompare(b.date) || a.slot - b.slot);
  const sphere = new THREE.SphereGeometry(1, 8, 6), transform = new THREE.Object3D();
  const settled = new THREE.InstancedMesh(sphere, new THREE.MeshStandardMaterial({ roughness: .55, metalness: .05, toneMapped: false }), Math.max(1, entries.length));
  settled.count = 0; settled.frustumCulled = false; group.add(settled);
  const positions = new Float32Array(entries.length * 3), colors = new Float32Array(entries.length * 3);
  entries.forEach((entry, i) => {
    transform.position.copy(entry.position); transform.scale.setScalar(0); transform.updateMatrix();
    settled.setMatrixAt(i, transform.matrix); settled.setColorAt(i, entry.color);
    colors.set([entry.color.r, entry.color.g, entry.color.b], i * 3);
  });
  const lights = new THREE.BufferGeometry();
  lights.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  lights.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const settledGlow = new THREE.Points(lights, new THREE.PointsMaterial({
    map: glow, size: .010, vertexColors: true, transparent: true, opacity: .035,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  settledGlow.frustumCulled = false; lights.setDrawRange(0, 0); group.add(settledGlow);

  let cursor = 0, date = '', clock = 0, flights = [], capacity = 0, flying, tails;
  function reserve(count) {
    if (capacity >= count) return;
    capacity = Math.max(256, 2 ** Math.ceil(Math.log2(count)));
    if (flying) { group.remove(flying, tails); flying.material.dispose(); tails.geometry.dispose(); tails.material.dispose(); }
    flying = new THREE.InstancedMesh(sphere, new THREE.MeshBasicMaterial({ toneMapped: false }), capacity);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(capacity * 6), 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(capacity * 6), 3));
    tails = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .45, depthWrite: false, toneMapped: false }));
    flying.frustumCulled = tails.frustumCulled = false;
    flying.count = 0; geometry.setDrawRange(0, 0); group.add(flying, tails);
  }
  reserve(256);
  let viewer = null;
  const inverseWorld = new THREE.Matrix4(), curvePoint = new THREE.Vector3();
  function setView(position, orientation) {
    viewer = {
      position: new THREE.Vector3().copy(position),
      forward: new THREE.Vector3(0, 0, -1).applyQuaternion(orientation),
      right: new THREE.Vector3(1, 0, 0).applyQuaternion(orientation),
      up: new THREE.Vector3(0, 1, 0).applyQuaternion(orientation),
    };
  }
  function settle(event) {
    const entry = entries[event.slot]; entry.ms += event.ms;
    transform.position.copy(entry.position); transform.scale.setScalar(sizeFor(entry.ms) * (layout?.sizeScale || 1)); transform.updateMatrix();
    settled.setMatrixAt(event.slot, transform.matrix);
    lights.attributes.position.setXYZ(event.slot, entry.position.x, entry.position.y, entry.position.z);
    settled.count = Math.max(settled.count, event.slot + 1);
    lights.setDrawRange(0, settled.count);
    settled.instanceMatrix.needsUpdate = true; lights.attributes.position.needsUpdate = true;
  }
  function launch(event) {
    const entry = entries[event.slot], seed = event.slot + Date.parse(event.date) / 86400000;
    const angle = random(seed, 71) * Math.PI * 2, width = .4 + random(seed, 73) * .45;
    // All azimuths around the city; the positive normal keeps the path outside Earth.
    const start = entry.position.clone().addScaledVector(entry.normal, .2 + random(seed, 79) * .35)
      .addScaledVector(entry.east, Math.cos(angle) * width).addScaledVector(entry.north, Math.sin(angle) * width);
    const flight = { ...event, start, born: clock + random(seed, 83) * .06, duration: .65 + random(seed, 89) * .3 };
    if (viewer) {
      const azimuth = random(seed, 97) * Math.PI * 2, spread = .9 + random(seed, 101) * 1.2;
      const side = layout?.converge ? Math.cos(azimuth) * spread : (random(seed, 97) < .5 ? -1 : 1) * (.7 + random(seed, 101) * .7);
      const height = layout?.converge ? Math.sin(azimuth) * spread : .3 + random(seed, 103) * .8;
      flight.startWorld = viewer.position.clone().addScaledVector(viewer.forward, -(.8 + random(seed, 107) * (layout?.converge ? 1.5 : 1)))
        .addScaledVector(viewer.right, side).addScaledVector(viewer.up, height);
      flight.controlWorld = viewer.position.clone().addScaledVector(viewer.forward, .6)
        .addScaledVector(viewer.right, side).addScaledVector(viewer.up, height);
      flight.duration = layout?.converge ? 1.8 + random(seed, 89) * .6 : 1.4 + random(seed, 89) * .5;
    }
    flights.push(flight);
  }
  function seek(nextDate, animate = true, seconds = clock) {
    clock = seconds;
    if (!animate || nextDate < date) {
      flights = []; cursor = 0; settled.count = 0; lights.setDrawRange(0, 0);
      entries.forEach((entry, i) => {
        entry.ms = 0; transform.position.copy(entry.position); transform.scale.setScalar(0); transform.updateMatrix(); settled.setMatrixAt(i, transform.matrix);
      });
      positions.fill(0); settled.instanceMatrix.needsUpdate = true; lights.attributes.position.needsUpdate = true;
      while (cursor < events.length && events[cursor].date <= nextDate) settle(events[cursor++]);
    } else {
      while (cursor < events.length && events[cursor].date <= nextDate) launch(events[cursor++]);
    }
    date = nextDate;
  }
  const head = new THREE.Vector3(), tail = new THREE.Vector3(), direction = new THREE.Vector3();
  function flightPoint(flight, t, out) {
    const entry = entries[flight.slot], target = entry.arrivalTarget || entry.position;
    // Every song first crosses the same city focus, then takes its settled place.
    if (entry.arrivalTarget) {
      if (t >= .85) return out.lerpVectors(target, entry.position, THREE.MathUtils.smoothstep(t, .85, 1));
      t /= .85;
    }
    if (!flight.control) return out.lerpVectors(flight.start, target, t);
    out.lerpVectors(flight.start, flight.control, t);
    curvePoint.lerpVectors(flight.control, target, t);
    out.lerp(curvePoint, t);
    // A manually rotated globe may put the destination on the far side.
    // Keep the decorative curve outside Earth even in that view.
    if (!layout && out.length() < radius + .02) out.setLength(radius + .02);
    return out;
  }
  function update(seconds, instant = false) {
    clock = seconds;
    reserve(flights.length);
    group.updateWorldMatrix(true, false); inverseWorld.copy(group.matrixWorld).invert();
    const active = []; let count = 0;
    for (const flight of flights) {
      const entry = entries[flight.slot], t = instant ? 1 : THREE.MathUtils.clamp((clock - flight.born) / flight.duration, 0, 1);
      if (t === 1) { settle(flight); continue; }
      active.push(flight);
      if (clock < flight.born) continue;
      if (flight.startWorld) {
        flight.start.copy(flight.startWorld).applyMatrix4(inverseWorld);
        flight.control = flight.controlWorld.clone().applyMatrix4(inverseWorld);
        flight.startWorld = flight.controlWorld = null;
      }
      const progress = THREE.MathUtils.smoothstep(t, 0, 1);
      flightPoint(flight, progress, head);
      transform.position.copy(head); transform.scale.setScalar(Math.max(.0025, sizeFor(flight.ms) * 1.4) * (layout?.sizeScale || 1)); transform.updateMatrix();
      flying.setMatrixAt(count, transform.matrix); flying.setColorAt(count, entry.color);
      if (flight.control) flightPoint(flight, Math.max(0, progress - .05), tail);
      else {
        direction.subVectors(flight.start, entry.position);
        tail.copy(head).addScaledVector(direction, .08 * Math.sin(Math.PI * t));
      }
      const p = tails.geometry.attributes.position, c = tails.geometry.attributes.color;
      p.setXYZ(count * 2, head.x, head.y, head.z); p.setXYZ(count * 2 + 1, tail.x, tail.y, tail.z);
      for (let j = 0; j < 2; j++) c.setXYZ(count * 2 + j, entry.color.r, entry.color.g, entry.color.b);
      count++;
    }
    flights = active; flying.count = count; tails.geometry.setDrawRange(0, count * 2);
    flying.instanceMatrix.needsUpdate = true;
    if (flying.instanceColor) flying.instanceColor.needsUpdate = true;
    tails.geometry.attributes.position.needsUpdate = true; tails.geometry.attributes.color.needsUpdate = true;
  }
  return { group, setView, seek, update, totals: () => ({ date, settledMs: entries.reduce((sum, e) => sum + e.ms, 0), inFlightMs: flights.reduce((sum, f) => sum + f.ms, 0), visibleSongs: entries.filter(e => e.ms > 0).length }) };
}
