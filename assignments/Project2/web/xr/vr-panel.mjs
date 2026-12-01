import * as THREE from '../vendor/three.module.js';
import { drawColorLegend } from '../color-legend.mjs';

const W = 1080, H = 400;
const slider = { left: 270, right: 1030, top: 222, bottom: 320 };
export function panelControl(uv) {
  const x = uv.x * W, y = (1 - uv.y) * H;
  if (x >= 865 && x <= 1048 && y >= 22 && y <= 88) return 'open';
  if (x >= 32 && x <= 220 && y >= 222 && y <= 310) return 'play';
  if (x >= slider.left && x <= slider.right && y >= slider.top && y <= slider.bottom) return 'time';
  return null;
}
export const timelineValue = uv => THREE.MathUtils.clamp((uv.x * W - slider.left) / (slider.right - slider.left), 0, 1);

// One canvas texture, one plane, native WebXR select events. No UI framework.
export function createVRPanel(xr, scene, actions, canvas = document.createElement('canvas')) {
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d'), texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.35, .5), new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  }));
  panel.renderOrder = 1000; panel.visible = false; scene.add(panel);
  const pointers = new THREE.Group(); scene.add(pointers);
  const captionCanvas = canvas.cloneNode(); captionCanvas.width = 1440; captionCanvas.height = 320;
  const captionContext = captionCanvas.getContext('2d');
  const captionTexture = new THREE.CanvasTexture(captionCanvas); captionTexture.colorSpace = THREE.SRGBColorSpace;
  const caption = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.65 * 320 / 1440),
    new THREE.MeshBasicMaterial({ map: captionTexture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  caption.renderOrder = 1000; caption.visible = false; scene.add(caption);
  // DOM overlays disappear in immersive WebXR, so give the legend its own plane.
  const legendCanvas = drawColorLegend(canvas.cloneNode());
  const legendTexture = new THREE.CanvasTexture(legendCanvas);
  legendTexture.colorSpace = THREE.SRGBColorSpace;
  const legend = new THREE.Mesh(new THREE.PlaneGeometry(.68, .64),
    new THREE.MeshBasicMaterial({ map: legendTexture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  legend.renderOrder = 1000; legend.visible = false; scene.add(legend);
  const raycaster = new THREE.Raycaster(), direction = new THREE.Vector3(), origin = new THREE.Vector3();
  let session, placed = false, owner = null, hover = null, state = {}, painted = '';
  const aimed = new Map(), scrubbing = new Set();
  const pressed = new Set(), buttons = new Map();
  let captionPainted = '';

  function paintCaption() {
    const key = `${state.date}|${state.place}|${state.handStatus}`;
    if (key === captionPainted) return;
    captionPainted = key;
    const ctx = captionContext; ctx.clearRect(0, 0, 1440, 320);
    ctx.font = '300 88px system-ui, sans-serif';
    ctx.fillStyle = '#e6f4ff'; ctx.shadowColor = '#72bbdd55'; ctx.shadowBlur = 18;
    const letters = [...(state.date || '')], spacing = 13;
    const width = letters.reduce((sum, char) => sum + ctx.measureText(char).width, 0) + Math.max(0, letters.length - 1) * spacing;
    let x = (1440 - width) / 2;
    for (const char of letters) { ctx.fillText(char, x, 134); x += ctx.measureText(char).width + spacing; }
    ctx.shadowBlur = 0; ctx.strokeStyle = '#b8e0f44d'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(610, 179); ctx.lineTo(830, 179); ctx.stroke();
    ctx.font = '400 34px system-ui, sans-serif'; ctx.fillStyle = '#b7cddd'; ctx.textAlign = 'center';
    ctx.fillText(state.place || '', 720, 241, 1380); ctx.textAlign = 'left';
    ctx.font = '22px system-ui, sans-serif'; ctx.fillStyle = '#a4bdcf'; ctx.textAlign = 'center';
    ctx.fillText(state.handStatus || '', 720, 295, 1380); ctx.textAlign = 'left';
    captionTexture.needsUpdate = true;
  }

  function text(value, x, y, size, color = '#eef7ff', maxWidth = 990) {
    c.font = `${size}px system-ui, sans-serif`; c.fillStyle = color;
    let label = String(value || '');
    while (label.length && c.measureText(label).width > maxWidth) label = label.slice(0, -2) + '…';
    c.fillText(label, x, y);
  }
  function paint() {
    paintCaption();
    const key = JSON.stringify([state.date?.slice(0, 4), state.track, state.artist, state.playing,
      state.available, state.status, Number(state.progress || 0).toFixed(4), hover]);
    if (key === painted) return;
    painted = key;
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#06101acc'; c.beginPath(); c.roundRect(0, 0, W, H, 24); c.fill();
    text(`${state.date?.slice(0, 4) || ''}  /  MOST PLAYED`, 32, 60, 23, '#9bb5c8');
    c.fillStyle = hover === 'open' ? '#36516a' : '#1a2b3b';
    c.beginPath(); c.roundRect(865, 22, 183, 66, 12); c.fill();
    text('Open player', 880, 63, 23);
    text(state.track || 'No track data', 32, 137, 34);
    text(`Spotify · ${state.artist || ''}`, 32, 180, 23, '#a4bdcf');
    c.fillStyle = !state.available ? '#263440' : hover === 'play' ? '#2b7965' : '#185443';
    c.beginPath(); c.roundRect(32, 222, 188, 88, 18); c.fill();
    text(!state.available ? 'Loading' : state.playing ? 'Pause' : 'Play', 64, 278, 31);
    c.lineWidth = hover === 'time' ? 9 : 6; c.strokeStyle = '#3d5264';
    c.beginPath(); c.moveTo(slider.left, 266); c.lineTo(slider.right, 266); c.stroke();
    const x = THREE.MathUtils.lerp(slider.left, slider.right, state.progress || 0);
    c.strokeStyle = '#a7e7ff'; c.beginPath(); c.moveTo(slider.left, 266); c.lineTo(x, 266); c.stroke();
    c.fillStyle = '#e3f7ff'; c.beginPath(); c.arc(x, 266, 13, 0, Math.PI * 2); c.fill();
    text(state.firstYear, slider.left, 310, 20, '#a4bdcf');
    text(state.lastYear, slider.right - 50, 310, 20, '#a4bdcf');
    text(state.status || 'Point + pinch / trigger · Hold the timeline to scrub', 32, 365, 20, '#a4bdcf');
    texture.needsUpdate = true;
  }
  function hit(source, frame, dragging = false) {
    const reference = xr.getReferenceSpace();
    const pose = reference && frame?.getPose(source.targetRaySpace, reference);
    if (!pose || !placed) return null;
    origin.copy(pose.transform.position);
    direction.set(0, 0, -1).applyQuaternion(pose.transform.orientation);
    raycaster.set(origin, direction);
    if (!dragging) return raycaster.intersectObject(panel, false)[0] || null;
    // While scrubbing, keep following the panel plane, even beyond its edges.
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(panel.quaternion);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, panel.position);
    const point = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (!point) return null;
    const local = panel.worldToLocal(point.clone());
    return { point, uv: new THREE.Vector2(local.x / 1.35 + .5, local.y / .5 + .5) };
  }
  function release() {
    if (owner) actions.onScrubEnd();
    owner = null;
  }
  function selectStart(event) {
    if (owner) return;
    scrubbing.delete(event.inputSource);
    buttons.delete(event.inputSource);
    const target = hit(event.inputSource, event.frame);
    const control = target && panelControl(target.uv);
    if (control) pressed.add(event.inputSource);
    if (control === 'play' || control === 'open') buttons.set(event.inputSource, control);
    if (control === 'time') {
      scrubbing.add(event.inputSource);
      owner = event.inputSource; actions.onScrubStart(); actions.onSeek(timelineValue(target.uv));
    }
  }
  // Commit buttons on the native completed select, not on pinch/trigger press-down.
  function select(event) {
    if (scrubbing.delete(event.inputSource)) return;
    const target = hit(event.inputSource, event.frame);
    const control = buttons.get(event.inputSource) || (target && panelControl(target.uv)) || aimed.get(event.inputSource);
    buttons.delete(event.inputSource);
    if (control === 'play' && state.available) actions.onPlay();
    if (control === 'open') actions.onOpenPlayer?.();
  }
  function selectEnd(event) {
    pressed.delete(event.inputSource);
    if (owner === event.inputSource) release();
  }
  function end() {
    release(); placed = false; panel.visible = caption.visible = legend.visible = pointers.visible = false; hover = null;
    aimed.clear(); scrubbing.clear();
    pressed.clear(); buttons.clear();
  }
  function bind(next) {
    if (session === next) return;
    if (session) {
      session.removeEventListener('selectstart', selectStart);
      session.removeEventListener('selectend', selectEnd);
      session.removeEventListener('select', select);
      session.removeEventListener('end', end);
    }
    end(); session = next;
    if (session) {
      session.addEventListener('selectstart', selectStart);
      session.addEventListener('selectend', selectEnd);
      session.addEventListener('select', select);
      session.addEventListener('end', end);
    }
  }
  function update(frame) {
    bind(xr.getSession());
    if (!session || !frame) return false;
    if (!placed) {
      const pose = frame.getViewerPose(xr.getReferenceSpace());
      if (!pose) return false;
      const eye = new THREE.Vector3().copy(pose.transform.position);
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(pose.transform.orientation);
      forward.y = 0; forward.normalize();
      panel.position.copy(eye).addScaledVector(forward, 1.8); panel.position.y -= 1.0;
      panel.lookAt(eye); panel.updateMatrixWorld(true);
      caption.position.copy(eye).addScaledVector(forward, 1.8); caption.position.y -= .46;
      caption.lookAt(eye); caption.updateMatrixWorld(true);
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0));
      legend.position.copy(eye).addScaledVector(forward, 1.8).addScaledVector(right, -1.10);
      legend.position.y -= .9;
      legend.lookAt(eye); legend.updateMatrixWorld(true);
      placed = true; panel.visible = caption.visible = legend.visible = pointers.visible = true;
    }
    if (owner && !Array.from(session.inputSources).includes(owner)) release();
    for (const source of pressed) if (!Array.from(session.inputSources).includes(source)) {
      pressed.delete(source); buttons.delete(source); scrubbing.delete(source);
    }
    hover = null; let i = 0;
    aimed.clear();
    for (const pointer of pointers.children) pointer.visible = false;
    for (const source of session.inputSources) {
      const target = hit(source, frame, source === owner);
      if (!target) { if (source === owner) release(); continue; }
      hover = panelControl(target.uv) || hover;
      aimed.set(source, panelControl(target.uv));
      if (source === owner) { hover = 'time'; actions.onSeek(timelineValue(target.uv)); }
      if (!pointers.children[i]) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(.008, 8, 6),
          new THREE.MeshBasicMaterial({ color: '#d3f2ff', depthTest: false, depthWrite: false }));
        dot.renderOrder = 1001; pointers.add(dot);
      }
      const pointer = pointers.children[i++]; pointer.position.copy(target.point); pointer.visible = true;
    }
    paint();
    // A resting hand ray often crosses this panel. Hover must not lock the map.
    return Boolean(owner) || pressed.size > 0;
  }
  return { update, setState(next) { state = next; }, end };
}
