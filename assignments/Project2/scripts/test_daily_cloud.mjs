import assert from 'node:assert/strict';
import { createDailyCloud } from '../web/daily-cloud.mjs';
import * as THREE from '../web/vendor/three.module.js';
const data = {
  locations: [{period_id:'p',city:'Tokyo'}, {period_id:'trip',city:''}],
  tracks: [{color:'#ff8800',valence:.8,energy:.7}],
  daily_listening: [
    {date:'2024-01-01',period_id:'p',track_index:0,listening_ms:1000},
    {date:'2024-01-03',period_id:'p',track_index:0,listening_ms:3000},
    {date:'2024-01-04',period_id:'trip',track_index:0,listening_ms:5000},
    {date:'2024-01-05',period_id:'p',track_index:0,listening_ms:0},
  ],
};
const cloud = createDailyCloud(data, {Tokyo:[35.68,139.69]}, 1.25, null, 0);
cloud.seek('2024-01-01',true,0);
assert.equal(cloud.totals().settledMs,0);
assert.equal(cloud.totals().inFlightMs,1000);
cloud.update(2);
assert.equal(cloud.totals().settledMs,1000);
const firstMatrix = new THREE.Matrix4(); cloud.group.children[0].getMatrixAt(0, firstMatrix);
const firstSize = new THREE.Vector3().setFromMatrixScale(firstMatrix).x;
const firstPosition = new THREE.Vector3().setFromMatrixPosition(firstMatrix);
cloud.seek('2024-01-02',true,2);
assert.equal(cloud.totals().inFlightMs,0); // An empty day does not invent an arrival.
cloud.seek('2024-01-03',true,2);
assert.equal(cloud.totals().settledMs,1000);
assert.equal(cloud.totals().inFlightMs,3000); // A repeat listen still flies in.
cloud.update(4);
assert.equal(cloud.totals().settledMs,4000);
assert.equal(cloud.totals().visibleSongs,1);
const grownMatrix = new THREE.Matrix4(); cloud.group.children[0].getMatrixAt(0, grownMatrix);
assert.ok(new THREE.Vector3().setFromMatrixScale(grownMatrix).x > firstSize);
assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(grownMatrix), firstPosition);
assert.equal(cloud.group.children[0].count, 1); // Replay grows the same instance.
const longHistory = structuredClone(data);
longHistory.daily_listening = [20, 21].map((hours, i) => ({date:`2024-01-0${i+1}`,period_id:'p',track_index:0,listening_ms:hours*3600000}));
const growing = createDailyCloud(longHistory, {Tokyo:[0,0]}, 1.25, null, 0);
growing.seek('2024-01-01', false, 0);
const before = new THREE.Matrix4(); growing.group.children[0].getMatrixAt(0, before);
growing.seek('2024-01-02', false, 0);
const after = new THREE.Matrix4(); growing.group.children[0].getMatrixAt(0, after);
assert.ok(new THREE.Vector3().setFromMatrixScale(after).x > new THREE.Vector3().setFromMatrixScale(before).x); // No plateau at the old 20-hour cap.

cloud.seek('2024-01-05',false,4);
assert.equal(cloud.totals().settledMs,4000); // Unknown cities and zero playtime do not get positions.
cloud.seek('2024-01-01',false,4);
assert.equal(cloud.totals().settledMs,1000); // No future listens after a backward seek.
cloud.seek('2024-01-03',false,4);
assert.equal(cloud.totals().inFlightMs,0);
assert.equal(cloud.totals().settledMs,4000);

// Incoming directions must occupy every quadrant around the city.
const directions = new Set();
const sample = structuredClone(data);
for (let i=0;i<32;i++) {
  sample.daily_listening=[{date:`2024-02-${String(i%28+1).padStart(2,'0')}`,period_id:'p',track_index:0,listening_ms:1000+i}];
  const c=createDailyCloud(sample,{Tokyo:[0,0]},1.25,null,0);
  c.seek('2024-03-01',true,0); c.update(.1);
  const matrix=new THREE.Matrix4(); c.group.children[2].getMatrixAt(0,matrix);
  const pos=new THREE.Vector3().setFromMatrixPosition(matrix);
  directions.add(`${pos.y>0}:${pos.z>0}`);
  assert.ok(pos.x>1.25); // Incoming paths stay outside Earth.
}
assert.equal(directions.size,4);
console.log('Daily cloud: actual dates, empty days, repeat listens, seeks and all arrival quadrants passed.');

// Different Spotify releases of the same named song share one dot and duration.
const duplicates = {
  locations: [{period_id:'p',city:'Tokyo'}],
  tracks: [
    {spotify_track_id:'a',artist:' Artist ',track:'Song',color:'#777777'},
    {spotify_track_id:'b',artist:'artist',track:'Ｓｏｎｇ',color:'#ff8800',valence:.8,energy:.7},
    {spotify_track_id:'c',artist:'artist',track:'Song - Remix',color:'#0088ff',valence:.2,energy:.4},
    {spotify_track_id:'d',artist:null,track:null,color:'#777777'},
    {spotify_track_id:'e',artist:null,track:null,color:'#777777'},
  ],
  daily_listening: [0,1,2,3,4].map(track_index=>({date:'2024-01-01',period_id:'p',track_index,listening_ms:1000})),
};
const merged=createDailyCloud(duplicates,{Tokyo:[0,0]},1.25,null,0);
merged.seek('2024-01-01',false);
assert.equal(merged.totals().visibleSongs,4); // Remix and unknown identities stay separate.
assert.equal(merged.totals().settledMs,5000);
assert.equal(merged.group.children[0].count,4);
const mergedColor=new THREE.Color(); merged.group.children[0].getColorAt(0,mergedColor);
assert.equal(mergedColor.getHexString(),'ff8800'); // Prefer an available real feature set.

// A cross-section contains varying depths, not just a spherical surface or plane.
const volume=structuredClone(duplicates);
volume.tracks=Array.from({length:100},(_,i)=>({artist:'artist',track:`song ${i}`,valence:.5,energy:.5,color:'#0088ff'}));
volume.daily_listening=volume.tracks.map((_,track_index)=>({date:'2024-01-01',period_id:'p',track_index,listening_ms:1000}));
const filled=createDailyCloud(volume,{Tokyo:[0,0]},1.25,null,0);
filled.seek('2024-01-01',false);
const depths=[];
for(let i=0;i<100;i++){
 const m=new THREE.Matrix4();filled.group.children[0].getMatrixAt(i,m);
 const pos=new THREE.Vector3().setFromMatrixPosition(m);
 assert.ok(pos.x>1.25); // Whole cloud stays outside the globe.
 assert.ok(pos.distanceTo(new THREE.Vector3(1.41,0,0))<.131);
 depths.push(pos.x);
}
assert.ok(Math.max(...depths)-Math.min(...depths)>.15);
console.log('Song identity merging, remix separation, preserved duration and filled 3D cloud passed.');

// Default filter is inclusive at 30 seconds and combines releases and cities.
const thresholdData = {
 locations: [{period_id:'p',city:'Tokyo'}, {period_id:'q',city:'London'}],
 tracks: [
  {artist:'A',track:'same',color:'#0088ff'},
  {artist:'A',track:'same',color:'#0088ff'},
  {artist:'A',track:'short',color:'#0088ff'},
 ],
 daily_listening: [
  {date:'2024-01-01',period_id:'p',track_index:0,listening_ms:15000},
  {date:'2024-01-02',period_id:'q',track_index:1,listening_ms:15000},
  {date:'2024-01-01',period_id:'p',track_index:2,listening_ms:29999},
 ],
};
const filtered=createDailyCloud(thresholdData,{Tokyo:[0,0],London:[0,90]},1.25,null);
filtered.seek('2024-01-02',false);
assert.equal(filtered.totals().visibleSongs,2); // One eligible song, two cities.
assert.equal(filtered.totals().settledMs,30000);
filtered.seek('2024-01-01',false);
assert.equal(filtered.totals().settledMs,15000); // Filter does not move future listens earlier.
console.log('30-second total threshold, ID/city aggregation and backward seek passed.');

// World-space launch points stay behind the viewer, even on a transformed globe.
const shoulderSides = new Set();
for (let i = 0; i < 16; i++) {
  const d = structuredClone(data);
  d.daily_listening = [{date:`2024-03-${String(i + 1).padStart(2, '0')}`,period_id:'p',track_index:0,listening_ms:30000}];
  const c = createDailyCloud(d, {Tokyo:[0,0]}, 1.25, null);
  c.group.position.set(0, 1.6, -4); c.group.rotation.y = -Math.PI / 2; c.group.scale.setScalar(2.2);
  const eye = new THREE.Vector3(0, 1.6, 0);
  c.setView(eye, new THREE.Quaternion());
  c.seek('2024-03-31', true, 0); c.update(.1);
  const m = new THREE.Matrix4(); c.group.children[2].getMatrixAt(0, m);
  const local = new THREE.Vector3().setFromMatrixPosition(m);
  const world = c.group.localToWorld(local.clone());
  assert.ok(world.z > eye.z); // Behind a viewer looking down -Z.
  assert.ok(Math.abs(world.x) > .6); // Shoulder clearance rather than a head-on origin.
  shoulderSides.add(Math.sign(world.x));
  c.update(1.2); c.group.children[2].getMatrixAt(0, m);
  const later = c.group.localToWorld(new THREE.Vector3().setFromMatrixPosition(m));
  assert.ok(later.z < eye.z); // Crosses into the forward view on the way to the city.
  assert.ok(new THREE.Vector3().setFromMatrixPosition(m).length() >= 1.25);
  c.update(3); assert.equal(c.totals().settledMs, 30000);
}
assert.equal(shoulderSides.size, 2);
console.log('Viewer-relative arrivals: behind the head, both shoulders, world transforms and unchanged listening totals passed.');
