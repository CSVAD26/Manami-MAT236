import assert from 'node:assert/strict';
import * as THREE from '../web/vendor/three.module.js';
import { createHandControls } from '../web/xr/hand-controls.mjs';

const scene = new THREE.Scene(), view = new THREE.Group();
const session = { inputSources: [] }, reference = {}, poses = new Map();
const xr = { getSession: () => session, getReferenceSpace: () => reference };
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
assert.equal(view.scale.x, 1); // Two open-finger UI pinches no longer zoom.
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
console.log('Hand controls: pinch rotation, release, hysteresis, two-fist zoom, two-pinch isolation, tracking loss, city recenter and desktop fallback passed.');
