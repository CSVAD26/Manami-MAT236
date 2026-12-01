import assert from 'node:assert/strict';
import * as THREE from '../web/vendor/three.module.js';
import { createVRPanel, panelControl, timelineValue } from '../web/xr/vr-panel.mjs';

const uv = (x, y) => new THREE.Vector2(x / 1080, 1 - y / 400);
assert.equal(panelControl(uv(100, 266)), 'play');
assert.equal(panelControl(uv(600, 266)), 'time');
assert.equal(panelControl(uv(600, 100)), null);
assert.equal(timelineValue(uv(270, 266)), 0);
assert.equal(timelineValue(uv(1030, 266)), 1);

const listeners = new Map(), poses = new Map();
const session = {
  inputSources: [],
  addEventListener(name, fn) { listeners.set(name, fn); },
  removeEventListener(name) { listeners.delete(name); },
};
let currentSession = session;
const xr = { getSession: () => currentSession, getReferenceSpace: () => ({}) };
const frame = {
  getViewerPose: () => ({ transform: { position: { x: 0, y: 1.6, z: 0 }, orientation: new THREE.Quaternion() } }),
  getPose: space => poses.get(space),
};
const context = new Proxy({ measureText: value => ({ width: value.length * 12 }) }, { get: (o, k) => o[k] || (() => {}) });
const canvas = { getContext: () => context, cloneNode: () => ({ getContext: () => context }) };
const scene = new THREE.Scene(), seeks = [];
let plays = 0, starts = 0, ends = 0, opens = 0;
const ui = createVRPanel(xr, scene, {
  onPlay() { plays++; }, onOpenPlayer() { opens++; }, onScrubStart() { starts++; }, onScrubEnd() { ends++; },
  onSeek(progress) { seeks.push(progress); },
}, canvas);
ui.setState({ date: '2024 / 01 / 01', available: true, progress: .5 });
assert.equal(ui.update(frame), false);
const panel = scene.children[0];
assert.equal(panel.visible, true);
assert.equal(scene.children[2].visible, true); // Separate frameless date caption.
assert.ok(scene.children[2].position.y > panel.position.y);
const legend = scene.children[3];
assert.equal(legend.visible, true);
assert.ok(legend.position.x < panel.position.x); // Legend sits beside the controls.
const source = { targetRaySpace: {} };
session.inputSources.push(source);
function aim(x, y = 266) {
  const target = panel.localToWorld(new THREE.Vector3((x / 1080 - .5) * 1.35, (.5 - y / 400) * .5, 0));
  const origin = new THREE.Vector3(0, 1.6, 0);
  const orientation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), target.sub(origin).normalize());
  poses.set(source.targetRaySpace, { transform: { position: origin, orientation } });
}
const select = type => listeners.get(type)({ inputSource: source, frame });
aim(100); assert.equal(ui.update(frame), false); // Hovering a control must not disable map gestures.
aim(600, 150); assert.equal(ui.update(frame), false); select('selectstart');
assert.equal(ui.update(frame), false); // Pressing panel whitespace also leaves map gestures available.
select('selectend');
aim(100); ui.update(frame); select('selectstart');
assert.equal(plays, 0); // Press-down must not trigger playback.
aim(1500); assert.equal(ui.update(frame), true); // Press retains panel ownership despite pinch aim jitter.
select('select'); assert.equal(plays, 1);
select('selectend'); assert.equal(ends, 0);
assert.equal(ui.update(frame), false); // Globe control returns after release away from panel.
ui.setState({ available: false }); select('select'); assert.equal(plays, 1);
aim(950, 50); ui.update(frame); select('select'); assert.equal(opens, 1);
ui.setState({ available: true });
aim(460); ui.update(frame); select('selectstart');
assert.equal(starts, 1); assert.ok(Math.abs(seeks.at(-1) - .25) < 1e-6);
aim(1500); ui.update(frame); assert.equal(seeks.at(-1), 1); // Drag beyond the end clamps safely.
select('selectend'); assert.equal(ends, 1);
aim(650); ui.update(frame); select('selectstart');
session.inputSources = []; ui.update(frame);
assert.equal(ends, 2); // Disconnected input cannot leave the timeline stuck.
currentSession = null; ui.update(undefined);
assert.equal(panel.visible, false); assert.equal(scene.children[2].visible, false); assert.equal(listeners.size, 0);
assert.equal(legend.visible, false);
currentSession = session; ui.update(frame);
assert.equal(panel.visible, true); // Re-entry binds new listeners and places the panel again.
assert.equal(legend.visible, true);
listeners.get('end')(); assert.equal(panel.visible, false);
console.log('VR panel: native select, play readiness, timeline drag/clamping, input loss and session cleanup passed.');
