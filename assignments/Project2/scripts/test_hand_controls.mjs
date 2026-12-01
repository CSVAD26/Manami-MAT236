import assert from 'node:assert/strict';
import * as THREE from '../web/vendor/three.module.js';
import { createHandControls } from '../web/xr/hand-controls.mjs';

const scene = new THREE.Scene(), view = new THREE.Group();
const listeners = new Map();
const session = { inputSources: [],
  addEventListener(name, fn) { listeners.set(name, fn); },
  removeEventListener(name) { listeners.delete(name); },
}, reference = {}, poses = new Map();
let currentSession = session;
const xr = { getSession: () => currentSession, getReferenceSpace: () => reference };
const frame = { getJointPose: joint => poses.get(joint) };
const controls = createHandControls(xr, scene, view);
function hand() {
  const thumb = {}, index = {};
  const joints = new Map([['thumb-tip', thumb], ['index-finger-tip', index], ['wrist', {}]]);
  for (const finger of ['middle', 'ring', 'pinky']) {
    joints.set(`${finger}-finger-phalanx-proximal`, {}); joints.set(`${finger}-finger-tip`, {});
  }
  const source = { hand: joints };
  session.inputSources.push(source);
  return { source, thumb, index };
}
function pose(hand, x, y = 1, gap = .01, grabbing = false) {
  poses.set(hand.thumb, { transform: { position: { x: x - gap / 2, y, z: -.4 } } });
  poses.set(hand.index, { transform: { position: { x: x + gap / 2, y, z: -.4 } } });
  const joint = (name, dy) => poses.set(hand.source.hand.get(name), { transform: { position: { x, y: y + dy, z: -.4 } } });
  joint('wrist', -.08);
  for (const finger of ['middle', 'ring', 'pinky']) {
    joint(`${finger}-finger-phalanx-proximal`, .01);
    joint(`${finger}-finger-tip`, grabbing ? 0 : .10);
  }

}
const left = hand();
pose(left, 0); controls.update(frame, true);
pose(left, .1, 1.05); controls.update(frame, true);
assert.ok(Math.abs(view.rotation.y - .3) < 1e-6);
assert.ok(Math.abs(view.rotation.x + .15) < 1e-6);
const rotation = view.rotation.clone();
pose(left, .1, 1.05, .06); controls.update(frame, true);
pose(left, .2, 1.05, .06); controls.update(frame, true);
assert.equal(view.rotation.y, rotation.y); // Released hands do not rotate.
pose(left, 0); controls.update(frame, true);
pose(left, .05, 1, .03); controls.update(frame, true);
assert.ok(view.rotation.y > rotation.y); // Hysteresis keeps a held pinch at 3cm.

const right = hand();
pose(left, -.15); pose(right, .15); controls.update(frame, true);
pose(left, -.3); pose(right, .3); controls.update(frame, true);
assert.equal(view.scale.x, 1.2); // Two pinches resize without requiring curled-finger joints.
assert.equal(controls.getStatus().gesture, 'zoom');
controls.reset();
const beforeGrab = view.rotation.y;
pose(left, -.15, 1, .06, true); pose(right, .15, 1, .06, true); controls.update(frame, true);
pose(left, -.3, 1, .06, true); pose(right, .3, 1, .06, true); controls.update(frame, true);
assert.equal(view.rotation.y, beforeGrab);
assert.equal(view.scale.x, 1.2); // Maximum safe manual zoom.
pose(left, -.06, 1, .06, true); pose(right, .06, 1, .06, true); controls.update(frame, true);
assert.ok(Math.abs(view.scale.x - .4) < 1e-6);
const yaw = view.rotation.y;
pose(right, .06, 1, .06); controls.update(frame, true);
assert.equal(view.rotation.y, yaw); // Two hands to one rebase without jumping.
poses.clear(); controls.update(frame, true);
pose(left, .8); controls.update(frame, true);
assert.equal(view.rotation.y, yaw); // Lost tracking cannot apply a stale delta.

controls.beginRecenter(); controls.recenter(.5);
assert.ok(view.scale.x > .4 && view.scale.x < 1);
controls.update(frame, false);
pose(left, .9); controls.update(frame, false);
controls.recenter(1);
assert.equal(view.scale.x, 1);
assert.ok(view.quaternion.angleTo(new THREE.Quaternion()) < 1e-6);
controls.update(frame, true); // Arrival while pinching establishes a new baseline.
assert.ok(view.quaternion.angleTo(new THREE.Quaternion()) < 1e-6);
pose(left, .95); controls.update(frame, true);
assert.ok(view.rotation.y > 0);
controls.reset();
assert.equal(view.scale.x, 1);
assert.equal(scene.children[0].visible, false);
controls.update(undefined, false); // Desktop browsers need no XR frame.
assert.equal(scene.children[0].visible, false);

// A curled-finger pinch used to be classified only as a fist and silently ignored.
session.inputSources = [left.source];
pose(left, 0, 1, .01, true); controls.update(frame, true);
pose(left, .08, 1, .01, true); controls.update(frame, true);
assert.ok(view.rotation.y > .2);
assert.equal(controls.getStatus().gesture, 'rotate');
assert.equal(controls.getStatus().trackedHands, 1);

// The runtime's pinch signal must work even with noisy/occluded fingertip poses.
controls.reset();
pose(left, 0, 1, .06); controls.update(frame, true);
listeners.get('selectstart')({ inputSource: left.source });
controls.update(frame, true);
pose(left, .08, 1, .06); controls.update(frame, true);
assert.ok(view.rotation.y > .2);
listeners.get('selectend')({ inputSource: left.source });
const releasedYaw = view.rotation.y;
pose(left, .16, 1, .06); controls.update(frame, true);
assert.equal(view.rotation.y, releasedYaw);
assert.equal(controls.getStatus().gesture, null);

// Joint radii represent fingertip pads; touching pads may have distant centres.
controls.reset();
pose(left, 0, 1, .04);
for (const joint of [left.thumb, left.index]) poses.get(joint).radius = .016;
controls.update(frame, true);
pose(left, .08, 1, .04);
for (const joint of [left.thumb, left.index]) poses.get(joint).radius = .016;
controls.update(frame, true);
assert.ok(view.rotation.y > .2);
listeners.get('selectstart')({ inputSource: left.source });
listeners.get('end')();
currentSession = null; controls.update(undefined, false);
assert.equal(listeners.size, 0);
assert.equal(controls.getStatus().trackedHands, 0);

// Zoom still works with only the two fingertip joints exposed by the runtime.
currentSession = session; session.inputSources = [left.source, right.source];
controls.reset();
for (const h of [left, right]) {
  for (const name of [...h.source.hand.keys()]) {
    if (name !== 'thumb-tip' && name !== 'index-finger-tip') h.source.hand.delete(name);
  }
}
const tips = (h, x) => {
  poses.set(h.thumb, { transform: { position: { x: x - .005, y: 1, z: -.4 } } });
  poses.set(h.index, { transform: { position: { x: x + .005, y: 1, z: -.4 } } });
};
tips(left, -.15); tips(right, .15); controls.update(frame, true);
tips(left, -.18); tips(right, .18); controls.update(frame, true);
assert.ok(Math.abs(view.scale.x - 1.2) < 1e-6);
tips(left, -.075); tips(right, .075); controls.update(frame, true);
assert.ok(Math.abs(view.scale.x - .5) < 1e-6);
const blockedScale = view.scale.x;
tips(left, -.3); tips(right, .3); controls.update(frame, false);
assert.equal(view.scale.x, blockedScale); // Panel ownership still protects UI gestures.
controls.update(frame, true);
assert.equal(view.scale.x, blockedScale); // Resume establishes a fresh baseline.
console.log('Hand controls: pinch rotation, native pinch, fingertip-only zoom, fists, panel blocking, tracking loss and reset passed.');
