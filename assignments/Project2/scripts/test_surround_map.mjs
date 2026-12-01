import assert from 'node:assert/strict';
import * as THREE from '../web/vendor/three.module.js';
import { createSurroundMap, mapPoint, mapBasis, routePoints, focusRotation, MAP_RADIUS, surroundZoomOffset } from '../web/xr/surround-map.mjs';
import { createDailyCloud } from '../web/daily-cloud.mjs';
import { createHandControls } from '../web/xr/hand-controls.mjs';

assert.ok(mapPoint(35, -180).distanceTo(mapPoint(35, 180)) < 1e-10);
// Scaling alone leaves angular size unchanged. Zoom must enlarge a visible
// geographic separation, while keeping the viewer strictly inside the sphere.
const angularSeparation = scale => {
  const point = mapPoint(0, 10).multiplyScalar(scale);
  point.z += surroundZoomOffset(scale);
  return Math.atan2(point.x, -point.z);
};
assert.equal(surroundZoomOffset(1), 0);
assert.ok(angularSeparation(.4) < angularSeparation(1));
assert.ok(angularSeparation(1.2) > angularSeparation(1));
assert.ok(angularSeparation(2) > angularSeparation(1.2));
for (const scale of [.4, .7, 1, 1.2, 2]) {
  assert.ok(Math.abs(surroundZoomOffset(scale)) < MAP_RADIUS * scale);
}
for (const lat of [-90,-60,0,35,90]) for (const lon of [-180,-121,0,139,180]) {
  assert.ok(Math.abs(mapPoint(lat,lon).length()-MAP_RADIUS)<1e-10);
}
assert.ok(mapPoint(90,0).distanceTo(mapPoint(90,139))<1e-10);
assert.ok(Math.abs(mapPoint(0,0).distanceTo(mapPoint(5,0))-mapPoint(0,0).distanceTo(mapPoint(0,5)))<1e-10);
for (const [lat,lon] of [[35.68,139.69],[51.51,-.13],[38.54,-121.74]]) {
  const q=focusRotation(lat,lon), p=mapPoint(lat,lon).applyQuaternion(q);
  assert.ok(Math.abs(p.x)<1e-8 && Math.abs(p.y)<1e-8 && p.z<0);
  const north=mapBasis(lat,lon).north.applyQuaternion(q);
  assert.ok(north.distanceTo(new THREE.Vector3(0,1,0))<1e-8);
}

assert.ok(mapPoint(0, 10).x > 0); // East appears on the right from the centre.
assert.ok(mapBasis(35, 139).normal.dot(mapPoint(0, 139)) < 0);
const seam = routePoints([35, 139], [38, -121]);
for (let i = 1; i < seam.length; i++) assert.ok(seam[i].distanceTo(seam[i - 1]) < .2);
for (const p of seam) assert.ok(Math.hypot(p.x, p.z) < MAP_RADIUS);

const context = new Proxy({}, { get: (o, k) => o[k] || (() => {}) });
globalThis.document = { createElement: () => ({ getContext: () => context }) };
const data = {
  locations: [{period_id:'a',city:'Tokyo',start_date:'2024-01-01'}, {period_id:'b',city:'Davis',start_date:'2024-02-01'}],
  tracks: [{artist:'A',track:'Song',color:'#ff8800',valence:.8,energy:.7}],
  daily_listening: [{date:'2024-01-01',period_id:'a',track_index:0,listening_ms:30000},
    {date:'2024-02-01',period_id:'b',track_index:0,listening_ms:60000}],
};
const cities = {Tokyo:[35.68,139.69],Davis:[38.54,-121.74]};
const map = createSurroundMap(data, {features:[]}, cities, null);
const wall = map.group.children[0];
const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,0,-1));
assert.equal(ray.intersectObject(wall).length > 0, true); // Geometry faces inward.
for (const [lat,lon] of [[35.68,139.69],[51.51,-.13],[38.54,-121.74]]) {
  ray.set(new THREE.Vector3(),mapPoint(lat,lon,1));
  const hit=ray.intersectObject(wall)[0];
  assert.ok(hit);
  assert.ok(Math.abs(hit.uv.x-(lon+180)/360)<.001);
  assert.ok(Math.abs(hit.uv.y-(lat+90)/180)<.001); // Image and city pins share the same unmirrored UVs.
}

map.setDate('2024-01-01', {city:'Tokyo'}, 0, true);
map.update(10); map.group.updateMatrixWorld(true);
const city = map.group.localToWorld(mapPoint(...cities.Tokyo));
assert.ok(Math.abs(city.x) < 1e-6 && Math.abs(city.y) < 1e-6 && city.z < 0);
const orientation = map.group.rotation.y;
assert.equal(map.setDate('2024-01-15', {city:'Tokyo'}, 10), false);
map.update(100); assert.equal(map.group.rotation.y, orientation);
// Turning the head between cities updates only the next destination, rather
// than pinning every destination to the direction used when entering VR.
const headTurn = 1.1;
map.setHeading(headTurn);
map.update(100);
assert.equal(map.group.rotation.y, orientation);
const parent = new THREE.Group(); parent.add(map.group);
parent.rotation.set(.3, -.6, 0); parent.scale.setScalar(1.7);
const hands = createHandControls({}, new THREE.Scene(), parent);
hands.beginRecenter();
map.setDate('2024-02-01', {city:'Davis'}, 100);
assert.equal(map.update(102) < 1, true);
assert.equal(map.update(105), 1);
hands.recenter(1); parent.updateMatrixWorld(true);
const currentForward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), headTurn);
const focusedCity = map.group.localToWorld(mapPoint(...cities.Davis)).normalize();
assert.ok(focusedCity.distanceTo(currentForward) < 1e-6);
assert.equal(parent.scale.x, 1); // Earlier zoom no longer offsets the destination.
assert.equal(map.group.position.length(),0); // City focus never translates the sphere away from its centre.
assert.equal(map.setDate('2024-02-02', {city:''}, 106), false); // No invented travel location.
map.cloud.seek('2024-03-01', false);
const globe = createDailyCloud(data, cities, 1.25, null); globe.seek('2024-03-01', false);
assert.deepEqual(map.cloud.totals(), globe.totals());
const m = new THREE.Matrix4(); map.cloud.group.children[0].getMatrixAt(0, m);
const point = new THREE.Vector3().setFromMatrixPosition(m);
assert.ok(Math.hypot(point.x, point.z) < MAP_RADIUS); // Songs float between viewer and map.
console.log('Inside sphere: constant radius, poles, no extra latitude stretch, inward faces, city/image UV alignment, north-up focus and unchanged listening totals passed.');

const rearQuadrants = new Set();
for (let i = 0; i < 32; i++) {
  const d = structuredClone(data);
  d.daily_listening = [{date:`2024-01-${String(i % 28 + 1).padStart(2,'0')}`,period_id:'a',track_index:0,listening_ms:30000}];
  const cloud = createDailyCloud(d, {Tokyo:[0,0]}, MAP_RADIUS, null, 30000, {basis:mapBasis,sizeScale:4,converge:true});
  const eye = new THREE.Vector3(0,1.6,0);
  cloud.group.position.copy(eye); cloud.setView(eye,new THREE.Quaternion());
  cloud.seek('2024-02-01',true,0); cloud.update(.1);
  const matrix = new THREE.Matrix4(); cloud.group.children[2].getMatrixAt(0,matrix);
  const first = new THREE.Vector3().setFromMatrixPosition(matrix);
  assert.ok(first.z > 0); // All starts are in the rear half-space.
  assert.ok(Math.hypot(first.x,first.y) > .75);
  rearQuadrants.add(`${first.x>0}:${first.y>0}`);
  let closest = Infinity;
  const focus = mapPoint(0,0,MAP_RADIUS-.6);
  for (let t=.11;t<2.7;t+=.01) {
    cloud.update(t);
    if (!cloud.group.children[2].count) continue;
    cloud.group.children[2].getMatrixAt(0,matrix);
    closest = Math.min(closest,new THREE.Vector3().setFromMatrixPosition(matrix).distanceTo(focus));
  }
  assert.ok(closest < .02); // Every trajectory crosses the same city focus before settling.
  assert.equal(cloud.totals().settledMs,30000);
}
assert.equal(rearQuadrants.size,4);
console.log('Surround arrivals: rear upper/lower/left/right origins converge on one city point and preserve listening totals.');
