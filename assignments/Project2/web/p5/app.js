import { getYearlyTopSongs, updateYearPanel } from '../top-songs.mjs';
import { createSpotifyPlayer } from '../spotify-player.mjs';
import { buildDailySongs, songScatter, listeningDotSize } from '../song-data.mjs';
import { createMapCanvas } from '../map-canvas.mjs';

const SECONDS_PER_MONTH = 3;
const RADIUS = 1.25;
const DAY_MS = 86400000;
const FLIGHT_SECONDS = 1.8;
const DOTS_PER_MESH = 64;
const $ = id => document.getElementById(id);
const radians = degrees => degrees * Math.PI / 180;
// p5 uses a downward Y axis. Longitude/latitude keep their geographic meaning.
const point = (lat, lon, r = RADIUS) => [
  r * Math.cos(radians(lat)) * Math.cos(radians(lon)),
  -r * Math.sin(radians(lat)),
  -r * Math.cos(radians(lat)) * Math.sin(radians(lon)),
];

async function start() {
  const urls = ['../data/listening.json', '../assets/land.geojson', '../data/city_points.json', '../data/spotify_playback.json'];
  const [data, land, cities, playback] = await Promise.all(urls.map(async url => {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load the local dataset. Run python3 web/build.py.');
    return response.json();
  }));
  const { songs, events } = buildDailySongs(data, cities);
  const topSongs = getYearlyTopSongs(data);
  const startTime = Date.parse(data.locations[0].start_date + 'T00:00:00Z');
  const end = data.locations.at(-1).end_date_exclusive;
  const lastDate = data.daily_listening.at(-1).date;
  const endTime = Date.parse((end || lastDate) + 'T00:00:00Z') - (end ? DAY_MS : 0);
  const lastDay = Math.floor((endTime - startTime) / DAY_MS);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const countries = { JP: 'Japan', GB: 'United Kingdom', US: 'United States', Europe: 'Europe' };
  const spotify = createSpotifyPlayer($('player-frame'), state => { $('player-note').textContent = state.status; });
  window.onSpotifyIframeApiReady = api => spotify.setApi(api);
  const script = document.createElement('script');
  script.src = 'https://open.spotify.com/embed/iframe-api/v1';
  script.onerror = () => spotify.fail();
  document.head.appendChild(script);

  new p5(p => {
    let day = 0;
    let shownDate = '';
    let shownYear = '';
    let cursor = 0;
    let flights = [];
    let dragging = false;
    let resumeAt = 0;

    let currentCity = '';
    let journeyStart = -Infinity;
    let view = { pitch: 0, yaw: 0, zoom: 1 };
    let viewFrom = { ...view };
    let viewTarget = { ...view };
    let texture, stars, camera;
    const dotMeshes = new Map(), changedMeshes = new Set();
    const dots = songs.map(({ city, track, index }) => {
      const [lat, lon] = cities[city];
      const normal = point(lat, lon, 1), east = [-Math.sin(radians(lon)), 0, -Math.cos(radians(lon))];
      const north = [-Math.sin(radians(lat)) * Math.cos(radians(lon)), -Math.cos(radians(lat)), Math.sin(radians(lat)) * Math.sin(radians(lon))];
      const { x, y, z } = songScatter(track, index);
      const position = normal.map((v, i) => v * (RADIUS + .16 + z * .13) + east[i] * x * .13 + north[i] * y * .13);
      return { city, color: track.color || '#4b5563', position, ms: 0 };
    });
    const routes = [];
    for (let i = 1; i < data.locations.length; i++) {
      const from = data.locations[i - 1];
      const to = data.locations[i];
      if (!cities[from.city] || !cities[to.city] || from.city === to.city) continue;
      const start = p.createVector(...point(...cities[from.city], 1));
      const end = p.createVector(...point(...cities[to.city], 1));
      const points = [];
      for (let j = 0; j <= 48; j++) {
        const t = j / 48;
        const radius = RADIUS + .02 + .16 * Math.sin(Math.PI * t);
        points.push(start.copy().slerp(end, t).mult(radius));
      }
      routes.push({ date: to.start_date, points });
    }

    function settle(event) {
      dots[event.slot].ms += event.ms;
      changedMeshes.add(Math.floor(event.slot / DOTS_PER_MESH));
    }
    function showDate(animate = true) {
      const date = new Date(startTime + Math.floor(day) * DAY_MS).toISOString().slice(0, 10);
      if (date === shownDate && animate) return;
      if (!animate || date < shownDate) {
        flights = [];
        cursor = 0;
        dots.forEach((dot, index) => {
          dot.ms = 0;
          changedMeshes.add(Math.floor(index / DOTS_PER_MESH));
        });
      }
      const arrivals = [];
      while (cursor < events.length && events[cursor].date <= date) arrivals.push(events[cursor++]);
      arrivals.forEach((event, i) => {
        if (animate && !reducedMotion) {
          flights.push({
            ...event,
            born: p.millis() / 1000 + i / arrivals.length * SECONDS_PER_MONTH / 30,
            angle: p.random(p.TWO_PI),
          });
        } else {
          settle(event);
        }
      });
      shownDate = date;
      updateTopSong(date.slice(0, 4));
      const place = data.locations.find(period => period.start_date <= date && (!period.end_date_exclusive || date < period.end_date_exclusive));
      $('date').textContent = date.replaceAll('-', ' / ');
      $('place').textContent = place ? [place.city, countries[place.country] || place.country].filter(Boolean).join(', ') : 'Location unknown';
      $('time').value = Math.floor(day);
      $('time').style.setProperty('--progress', `${lastDay ? day / lastDay * 100 : 0}%`);
      $('time').setAttribute('aria-valuetext', `${date} ${$('place').textContent}`);
      focusCity(place);
    }

    function updateTopSong(year) {
      if (year === shownYear) return;
      shownYear = year;
      const top = topSongs.get(year);
      const setting = playback[year];
      let startSeconds = 30;
      if (setting && setting.spotify_track_id === top?.spotify_track_id) {
        startSeconds = setting.start_seconds ?? 30;
      }
      updateYearPanel(year, top);
      spotify.select(top, startSeconds);
    }

    function focusCity(place) {
      if (!cities[place?.city] || place.city === currentCity) return;
      const [lat, lon] = cities[place.city];
      const yaw = radians(-90 - lon);
      const turn = Math.atan2(Math.sin(yaw - view.yaw), Math.cos(yaw - view.yaw));
      viewFrom = { ...view };
      viewTarget = {
        pitch: -radians(lat),
        yaw: view.yaw + turn,
        zoom: place.country === 'JP' ? 1.35 : 1,
      };
      journeyStart = currentCity && !reducedMotion ? p.millis() / 1000 : -Infinity;
      currentCity = place.city;
      camera.camera();
    }

    p.setup = function setup() {
      p.createCanvas(innerWidth, innerHeight, p.WEBGL).parent('scene');
      camera = p.createCamera();
      p.pixelDensity(Math.min(devicePixelRatio, 1.5));
      texture = p.createGraphics(2048, 1024);
      texture.pixelDensity(1);
      texture.drawingContext.drawImage(createMapCanvas(land), 0, 0);
      stars = Array.from({ length: 1200 }, () => p5.Vector.random3D().mult(1500));
      $('time').max = lastDay;
      $('first-year').textContent = data.locations[0].start_date.slice(0, 4);
      $('last-year').textContent = new Date(startTime + lastDay * DAY_MS).getUTCFullYear();
      $('time').onpointerdown = () => { dragging = true; };
      const release = () => {
        if (dragging) resumeAt = p.millis() + 3500;
        dragging = false;
      };
      addEventListener('pointerup', release);
      addEventListener('pointercancel', release);
      $('time').oninput = event => {
        day = Number(event.target.value);
        resumeAt = p.millis() + 3500;
        showDate(false);
      };
      showDate(false);
      $('loading').hidden = true;
    };

    function drawDots() {
      for (const index of changedMeshes) {
        if (dotMeshes.has(index)) p.freeGeometry(dotMeshes.get(index));
        const start = index * DOTS_PER_MESH;
        const visible = dots.slice(start, start + DOTS_PER_MESH).filter(dot => dot.ms > 0);
        dotMeshes.delete(index);
        if (!visible.length) continue;
        // Rebuild at most 64 dots when a song grows, rather than a whole city.
        dotMeshes.set(index, p.buildGeometry(() => {
          p.noStroke();
          for (const dot of visible) {
            p.push();
            p.translate(...dot.position);
            p.fill(dot.color);
            p.sphere(listeningDotSize(dot.ms), 6, 4);
            p.pop();
          }
        }));
      }
      changedMeshes.clear();
      p.noStroke();
      p.fill(255);
      for (const geometry of dotMeshes.values()) p.model(geometry);
    }
    function launchFlight(flight) {
      // Start outside the screen. p5 handles the current camera and globe rotation.
      const x = p.width / 2 + Math.cos(flight.angle) * p.width;
      const y = p.height / 2 + Math.sin(flight.angle) * p.height;
      const target = p.createVector(...dots[flight.slot].position);
      flight.start = p.screenToWorld(x, y);
      flight.control1 = p.screenToWorld(x + Math.sin(flight.angle) * p.width * .3,
        y - Math.cos(flight.angle) * p.height * .3);
      flight.control2 = target.copy().mult(1.5);
      flight.head = p.createVector();
    }
    function setFlightPosition(flight, progress) {
      const t = progress * progress * (3 - 2 * progress);
      const target = dots[flight.slot].position;
      const { start, control1, control2 } = flight;
      flight.head.set(
        p.bezierPoint(start.x, control1.x, control2.x, target[0], t),
        p.bezierPoint(start.y, control1.y, control2.y, target[1], t),
        p.bezierPoint(start.z, control1.z, control2.z, target[2], t),
      );
    }
    function drawFlights(seconds) {
      p.noFill(); p.strokeWeight(.8);
      p.beginShape(p.LINES);
      const active = [];
      for (const flight of flights) {
        const progress = (seconds - flight.born) / FLIGHT_SECONDS;
        if (progress >= 1) {
          settle(flight);
          continue;
        }
        active.push(flight);
        if (progress < 0) continue;
        if (!flight.start) launchFlight(flight);
        const tailLength = .045 * Math.sin(Math.PI * progress);
        const head = flight.head;
        setFlightPosition(flight, Math.max(0, progress - tailLength));
        p.stroke(dots[flight.slot].color);
        for (let i = 1; i <= 12; i++) {
          p.vertex(head.x, head.y, head.z);
          const t = Math.max(0, progress - tailLength * (1 - i / 12));
          setFlightPosition(flight, t);
          p.vertex(head.x, head.y, head.z);
        }
      }
      flights = active;
      p.endShape();
      p.noStroke();
      for (const flight of flights) {
        if (!flight.head) continue;
        p.push();
        p.translate(flight.head.x, flight.head.y, flight.head.z);
        p.fill(dots[flight.slot].color);
        p.sphere(.004, 6, 4);
        p.pop();
      }
    }
    p.draw = function draw() {
      const seconds = p.millis() / 1000;
      if (!dragging && p.millis() >= resumeAt) {
        day += Math.min(p.deltaTime / 1000, .1) * 30 / SECONDS_PER_MONTH;
        if (day >= lastDay + 1) day = 0;
        showDate();
      }
      const t = Math.max(0, Math.min(1, (seconds - journeyStart) / 4.5));
      const ease = t * t * (3 - 2 * t);
      view.pitch = p.lerp(viewFrom.pitch, viewTarget.pitch, ease);
      view.yaw = p.lerp(viewFrom.yaw, viewTarget.yaw, ease);
      view.zoom = p.lerp(viewFrom.zoom, viewTarget.zoom, ease);
      if (t < 1) camera.camera();
      else p.orbitControl(.65, .65, .8);
      $('view-hint').textContent = t < 1 ? 'Moving to the next city…' : 'Drag to rotate · Scroll or pinch to zoom';
      p.background('#02050d');
      p.stroke('#8ca7bc'); p.strokeWeight(1); p.beginShape(p.POINTS);
      for (const star of stars) p.vertex(star.x, star.y, star.z);
      p.endShape();
      p.ambientLight(200); p.directionalLight(130, 160, 185, -.4, .2, -1);
      p.push();
      const scale = Math.min(p.width * .26, p.height * .30) / RADIUS * view.zoom;
      p.scale(scale);
      p.rotateX(view.pitch);
      p.rotateY(view.yaw);
      p.noStroke();
      p.push();
      p.texture(texture);
      p.rotateY(-p.HALF_PI);
      p.sphere(RADIUS, 72, 36);
      p.pop();
      p.noFill(); p.stroke('#50adbe'); p.strokeWeight(.6);
      for (const route of routes) {
        if (route.date > shownDate) continue;
        p.beginShape(); for (const v of route.points) p.vertex(v.x, v.y, v.z); p.endShape();
      }
      drawFlights(seconds);
      drawDots();
      p.pop();
    };
    p.windowResized = () => { p.resizeCanvas(innerWidth, innerHeight); };
  });
}
start().catch(error => { $('loading').textContent = error.message; console.error(error); });
