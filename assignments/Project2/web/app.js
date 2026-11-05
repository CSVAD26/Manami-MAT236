import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { summarizeMusic, updateYearPanel } from './music-insights.mjs';
import { createDailyCloud } from './daily-cloud.mjs';
import { createSpotifyPlayer } from './spotify-player.mjs';

// Change this to set the pace of the film.
const SECONDS_PER_MONTH = 3.5;
const SPOTIFY_START_SECONDS = 30; // Trial offset; not an automatically detected chorus.
const RADIUS = 1.25;
let cityPoints;
const $ = id => document.getElementById(id);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#02050d');
scene.add(new THREE.AmbientLight('#8bacce', 1.6));
const sunlight = new THREE.DirectionalLight('#b7d7e4', .9);
sunlight.position.set(-3, 5, 4); scene.add(sunlight);
const camera = new THREE.PerspectiveCamera(43, innerWidth / innerHeight, .05, 100);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('scene').appendChild(renderer.domElement);
const world = new THREE.Group(); world.position.set(0, 1.5, -4); scene.add(world);
const handView = new THREE.Group(); world.add(handView);
const globe = new THREE.Group(); handView.add(globe);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(world.position);
controls.enablePan = false;
controls.enableDamping = false; // Stop as soon as the user releases the globe.
controls.rotateSpeed = .55; controls.zoomSpeed = .8;
controls.minDistance = 3.2; controls.maxDistance = 14;
const homeView = () => new THREE.Vector3(0, 1.5, innerWidth < innerHeight ? 2.6 : 1.2);
const cityCameraFrom = new THREE.Spherical();
const cityCameraOffset = new THREE.Vector3();
let viewInitialized = false, savedDesktopView;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coords = (lat, lon, radius = RADIUS) => {
  const a = THREE.MathUtils.degToRad(lat), b = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(radius * Math.cos(a) * Math.cos(b), radius * Math.sin(a), -radius * Math.cos(a) * Math.sin(b));
};

// One small procedural texture supplies all soft light, with no image downloads.
function glowTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d'), gradient = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, '#ffffff'); gradient.addColorStop(.18, '#ffffffb0');
  gradient.addColorStop(.5, '#ffffff25'); gradient.addColorStop(1, '#ffffff00');
  c.fillStyle = gradient; c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}
const glow = glowTexture();
const stars = new Float32Array(2600 * 3);
for (let i = 0; i < 2600; i++) {
  const y = 1 - 2 * (i + .5) / 2600, angle = i * 2.39996323;
  const distance = 18 + (i * .618034 % 1) * 22;
  const r = Math.sqrt(1 - y * y) * distance;
  stars.set([Math.cos(angle) * r, y * distance, Math.sin(angle) * r], i * 3);
}
const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute('position', new THREE.BufferAttribute(stars, 3));
scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({
  color: '#b8d5eb', map: glow, size: .065, transparent: true, opacity: .75, depthWrite: false,
})));
for (const [x, y, color] of [[-9, 6, '#173369'], [10, -3, '#3a1d55']]) {
  const cloud = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glow, color, transparent: true, opacity: .14, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  cloud.position.set(x, y, -19); cloud.scale.set(35, 22, 1); scene.add(cloud);
}

function buildEarth(land) {
  const canvas = document.createElement('canvas'); canvas.width = 2048; canvas.height = 1024;
  const c = canvas.getContext('2d');
  c.fillStyle = '#02070e'; c.fillRect(0, 0, 2048, 1024);
  c.strokeStyle = '#0a1620'; c.lineWidth = 1;
  for (let x = 0; x <= 2048; x += 2048 / 24) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 1024); c.stroke(); }
  for (let y = 0; y <= 1024; y += 1024 / 12) { c.beginPath(); c.moveTo(0, y); c.lineTo(2048, y); c.stroke(); }
  c.fillStyle = '#0c1c25'; c.strokeStyle = '#24424d';
  for (const feature of land.features) {
    const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const polygon of polygons) {
      c.beginPath();
      for (const ring of polygon) {
        ring.forEach(([lon, lat], i) => {
          const x = (lon + 180) / 360 * 2048, y = (90 - lat) / 180 * 1024;
          if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
        });
        c.closePath();
      }
      c.fill('evenodd'); c.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  globe.add(new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 96, 64), new THREE.MeshPhongMaterial({ map: texture, specular: '#000000', shininess: 0 })));
  const atmosphere = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color('#42d6ed') } },
    vertexShader: `varying vec3 n, view;
      void main() { vec4 p = modelViewMatrix * vec4(position, 1.0);
        n = normalize(normalMatrix * normal); view = -p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 color; varying vec3 n, view;
      void main() { float rim = pow(1.0 - max(dot(normalize(n), normalize(view)), 0.0), 3.0);
        gl_FragColor = vec4(color, rim * .4);
        #include <colorspace_fragment>
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  globe.add(new THREE.Mesh(new THREE.SphereGeometry(RADIUS * 1.018, 72, 48), atmosphere));
}

// Schematic connections between consecutive known cities, never flight paths.
function buildRoutes(locations) {
  const routes = [], markers = [];
  for (let i = 1; i < locations.length; i++) {
    const from = locations[i - 1], to = locations[i];
    if (!cityPoints[from.city] || !cityPoints[to.city] || from.city === to.city) continue;
    const start = coords(...cityPoints[from.city], 1), end = coords(...cityPoints[to.city], 1);
    const axis = new THREE.Vector3().crossVectors(start, end).normalize();
    const angle = start.angleTo(end), points = [];
    for (let j = 0; j <= 64; j++) {
      const t = j / 64;
      points.push(start.clone().applyAxisAngle(axis, angle * t)
        .multiplyScalar(RADIUS + .018 + (.12 + .025 * (i % 3)) * Math.sin(Math.PI * t)));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, .0009, 5, false), new THREE.MeshBasicMaterial({
      color: '#70edff', transparent: true, opacity: .35, depthWrite: false, toneMapped: false,
    }));
    line.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 64, .006, 5, false), new THREE.MeshBasicMaterial({
      color: '#30d9f4', transparent: true, opacity: .035, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false,
    })));
    line.visible = false; globe.add(line);
    const tail = new THREE.BufferGeometry();
    tail.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3));
    const comet = new THREE.Points(tail, new THREE.PointsMaterial({
      color: '#d0efff', map: glow, size: .035, transparent: true, opacity: .8,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    comet.visible = false; globe.add(comet);
    routes.push({ line, comet, curve, date: to.start_date, offset: i * .17 });
  }
  for (const [city, point] of Object.entries(cityPoints)) {
    const pin = new THREE.Mesh(new THREE.SphereGeometry(.005, 12, 8), new THREE.MeshBasicMaterial({ color: '#c4faff' }));
    pin.position.copy(coords(...point, RADIUS + .025)); pin.visible = false; globe.add(pin);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow, color: '#37e3ff', transparent: true, opacity: .12,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    halo.scale.setScalar(.075); pin.add(halo);
    const firstDate = locations.find(p => p.city === city)?.start_date;
    markers.push({ city, pin, date: firstDate });
  }
  return { routes, markers };
}
async function init() {
  const responses = await Promise.all([fetch('./data/listening.json'), fetch('./assets/land.geojson'), fetch('./data/city_points.json'), fetch('./data/spotify_playback.json', { cache: 'no-store' })]);
  if (responses.some(r => !r.ok)) throw new Error('Could not load the data');
  const [data, land, points, playbackSettings] = await Promise.all(responses.map(r => r.json()));
  cityPoints = points;
  buildEarth(land);
  const { routes, markers } = buildRoutes(data.locations);
  if (!data.daily_listening) throw new Error('Rebuild the dataset to include daily listening records');
  const cloud = createDailyCloud(data, cityPoints, RADIUS, glow); globe.add(cloud.group);
  const viewerPosition = new THREE.Vector3(), viewerOrientation = new THREE.Quaternion();
  function updateArrivalView(frame) {
    const pose = renderer.xr.isPresenting && frame?.getViewerPose(renderer.xr.getReferenceSpace());
    if (pose) cloud.setView(pose.transform.position, pose.transform.orientation);
    else cloud.setView(camera.getWorldPosition(viewerPosition), camera.getWorldQuaternion(viewerOrientation));
  }

  const rowsByMonth = new Map();
  for (const row of data.listening) {
    if (!rowsByMonth.has(row.month)) rowsByMonth.set(row.month, []);
    rowsByMonth.get(row.month).push(row);
  }
  // The calendar and arrivals use UTC dates. The top song is a full-year summary.
  const DAY_MS = 86400000;
  const first = data.locations[0].start_date;
  const lastMonth = [...rowsByMonth.keys()].sort().at(-1);
  const lastPeriodEnd = data.locations.at(-1).end_date_exclusive;
  const startTime = Date.parse(`${first}T00:00:00Z`);
  const endTime = lastPeriodEnd
    ? Date.parse(`${lastPeriodEnd}T00:00:00Z`) - DAY_MS
    : Date.UTC(Number(lastMonth.slice(0, 4)), Number(lastMonth.slice(5)), 0);
  const lastDay = Math.floor((endTime - startTime) / DAY_MS);
  const insights = summarizeMusic(data);
  let shownYear, selectedTrack;
  const spotify = createSpotifyPlayer($('player-frame'), state => {
    $('player-note').textContent = state.status;
  });
  window.onSpotifyIframeApiReady = api => spotify.setApi(api);
  const spotifyScript = document.createElement('script');
  spotifyScript.src = 'https://open.spotify.com/embed/iframe-api/v1';
  spotifyScript.onerror = () => spotify.fail();
  document.head.appendChild(spotifyScript);
  function updatePlayer(track) {
    selectedTrack = track;
    const setting = playbackSettings[shownYear];
    const seconds = setting && setting.spotify_track_id === track?.spotify_track_id ? setting.start_seconds : SPOTIFY_START_SECONDS;
    spotify.select(track, seconds);
  }
  const countries = { JP: 'Japan', GB: 'United Kingdom', US: 'United States', Europe: 'Europe' };
  let day = 0, lastDate = '', resumeAt = 0;
  let dragging = false, previousTime;
  let targetX = .3, targetY = 0, targetZoom = 1.62, lastCity = '', journeyStart = -Infinity;
  let fromX = 0, fromY = 0, rotationDelta = 0, fromScale = 1.62;

  function showDate(animate = true) {
    const date = new Date(startTime + Math.floor(day) * DAY_MS).toISOString().slice(0, 10);
    if (date === lastDate) return;
    lastDate = date;
    const year = date.slice(0, 4);
    if (year !== shownYear) {
      shownYear = year;
      const stats = insights.yearly.get(year);
      updateYearPanel(year, stats);
      updatePlayer(stats?.top);
    }
    cloud.seek(date, animate && !reducedMotion, performance.now() / 1000);
    const place = data.locations.find(p => p.start_date <= date && (!p.end_date_exclusive || date < p.end_date_exclusive));
    const visitedRoutes = routes.filter(route => route.date <= date);
    const latestRoute = visitedRoutes.at(-1);
    for (const route of routes) {
      route.line.visible = route.date <= date;
      route.comet.visible = route.line.visible && !reducedMotion;
      route.comet.material.opacity = route === latestRoute ? .65 : .18;
      route.line.material.opacity = route === latestRoute ? .55 : .18;
    }
    for (const marker of markers) {
      marker.pin.visible = Boolean(marker.date && marker.date <= date);
      marker.pin.scale.setScalar(marker.city === place?.city ? 1.7 : 1);
    }
    const country = countries[place?.country] || place?.country;
    const label = place ? [place.city, country].filter(Boolean).join(', ') : 'Location unknown';
    const focus = cityPoints[place?.city];
    if (focus) {
      targetZoom = place.country === 'JP' ? 2.2 : 1.62;
      targetX = THREE.MathUtils.degToRad(focus[0]); targetY = THREE.MathUtils.degToRad(-90 - focus[1]);
      if (lastCity !== place.city) {
        if (lastCity) {
          journeyStart = performance.now() / 1000;
          fromX = globe.rotation.x; fromY = globe.rotation.y; fromScale = world.scale.x;
          cityCameraFrom.setFromVector3(cityCameraOffset.copy(camera.position).sub(world.position));
          rotationDelta = Math.atan2(Math.sin(targetY - fromY), Math.cos(targetY - fromY));
        }
        lastCity = place.city;
        $('place').classList.remove('arriving'); void $('place').offsetWidth; $('place').classList.add('arriving');
      }
    }
    $('date').textContent = date.replaceAll('-', ' / ');
    $('place').textContent = label;
    $('time').value = Math.floor(day);
    $('time').style.setProperty('--progress', `${day / lastDay * 100}%`);
    $('time').setAttribute('aria-valuetext', `${date} ${label}`);
  }
  $('time').max = lastDay;
  $('first-year').textContent = first.slice(0, 4);
  $('last-year').textContent = new Date(endTime).getUTCFullYear();
  $('time').addEventListener('pointerdown', () => { dragging = true; });
  addEventListener('pointerup', () => {
    if (dragging) resumeAt = performance.now() + 3500;
    dragging = false;
  });
  addEventListener('pointercancel', () => { dragging = false; });
  $('time').addEventListener('input', event => {
    day = Number(event.target.value); resumeAt = performance.now() + 3500;
    showDate(false);
  });
  updateArrivalView();
  showDate(); globe.rotation.set(targetX, targetY, 0); world.scale.setScalar(reducedMotion ? 1.8 : targetZoom);
  $('loading').hidden = true;
  renderer.setAnimationLoop((time, frame) => {
    updateArrivalView(frame);
    const dt = previousTime === undefined ? 0 : Math.min((time - previousTime) / 1000, .1); previousTime = time;
    if (!dragging && time >= resumeAt) {
      day += dt * 30 / SECONDS_PER_MONTH;
      if (day >= lastDay + 1) day = 0;
      showDate();
    }
    const seconds = time / 1000;
    const journey = Math.min(1, Math.max(0, (seconds - journeyStart) / 4.5));
    for (const route of routes) {
      if (!route.comet.visible) continue;
      const attribute = route.comet.geometry.attributes.position;
      for (let i = 0; i < 8; i++) {
        const t = ((seconds * .08 + route.offset - i * .008) % 1 + 1) % 1;
        const point = route.curve.getPoint(t); attribute.setXYZ(i, point.x, point.y, point.z);
      }
      attribute.needsUpdate = true;
      route.comet.geometry.computeBoundingSphere();
    }
    // All transforms stop exactly at arrival. Only a city change starts a shot.
    if (journey < 1) {
      const turn = THREE.MathUtils.smoothstep(journey, .2, .8);
      globe.rotation.set(THREE.MathUtils.lerp(fromX, targetX, turn), fromY + rotationDelta * turn, 0);
      const pullBack = THREE.MathUtils.smoothstep(journey, 0, .25);
      const closeUp = THREE.MathUtils.smoothstep(journey, .65, 1);
      const zoom = THREE.MathUtils.lerp(fromScale, 1.02, pullBack) + (targetZoom - 1.02) * closeUp;
      world.scale.setScalar(reducedMotion ? 1.8 : zoom);
      if (!renderer.xr.isPresenting) {
        const t = THREE.MathUtils.smoothstep(journey, 0, 1);
        const angle = Math.atan2(Math.sin(-cityCameraFrom.theta), Math.cos(-cityCameraFrom.theta));
        cityCameraOffset.setFromSphericalCoords(
          THREE.MathUtils.lerp(cityCameraFrom.radius, homeView().distanceTo(world.position), t),
          THREE.MathUtils.lerp(cityCameraFrom.phi, Math.PI / 2, t),
          cityCameraFrom.theta + angle * t,
        );
        camera.position.copy(world.position).add(cityCameraOffset);
        camera.lookAt(world.position);
      }
    } else {
      globe.rotation.set(targetX, targetY, 0);
      world.scale.setScalar(reducedMotion ? 1.8 : targetZoom);
    }
    controls.enabled = journey === 1 && !renderer.xr.isPresenting;
    if (controls.enabled) controls.update();
    $('view-hint').textContent = journey < 1 ? 'Moving to the next city…' : 'Drag to rotate · Scroll or pinch to zoom';
    cloud.update(seconds, reducedMotion);
    renderer.render(scene, camera);
  });
}
function resize() {
  if (renderer.xr.isPresenting) return;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (!viewInitialized) { camera.position.copy(homeView()); viewInitialized = true; }
  controls.update();
}
addEventListener('resize', resize); resize();
init().catch(error => { $('loading').textContent = error.message; console.error(error); });
