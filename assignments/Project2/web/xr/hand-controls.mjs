import * as THREE from '../vendor/three.module.js';

// Hand poses are in the XR reference space, in metres. No extra hand-model assets.
export function createHandControls(xr, scene, view, { maxScale = 1.2 } = {}) {
  const markers = new THREE.Group(); scene.add(markers);
  const geometry = new THREE.SphereGeometry(.007, 8, 6);
  for (let i = 0; i < 4; i++) {
    markers.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: '#bcefff' })));
  }
  markers.visible = false;
  const pinches = new Map(), grasps = new Map();
  // Use the headset's pinch events as well as joint distances. Fingertip centres
  // need not meet when the pads touch, especially with partly occluded fingers.
  const nativePinches = new Set();
  let boundSession = null;
  const selectStart = event => { if (event.inputSource.hand) nativePinches.add(event.inputSource); };
  const selectEnd = event => { nativePinches.delete(event.inputSource); };
  const sessionEnd = () => { nativePinches.clear(); gesture = null; };
  function bind(session) {
    if (session === boundSession) return;
    if (boundSession) {
      boundSession.removeEventListener('selectstart', selectStart);
      boundSession.removeEventListener('selectend', selectEnd);
      boundSession.removeEventListener('end', sessionEnd);
    }
    nativePinches.clear(); boundSession = session;
    if (session) {
      session.addEventListener('selectstart', selectStart);
      session.addEventListener('selectend', selectEnd);
      session.addEventListener('end', sessionEnd);
    }
  }
  let gesture = null;
  let trackedHands = 0;
  const rotationFrom = new THREE.Quaternion(), identity = new THREE.Quaternion();
  let scaleFrom = 1;

  function reset() {
    trackedHands = 0;
    gesture = null; pinches.clear(); grasps.clear(); markers.visible = false;
    view.quaternion.identity(); view.scale.setScalar(1);
  }
  function beginRecenter() {
    gesture = null;
    rotationFrom.copy(view.quaternion); scaleFrom = view.scale.x;
  }
  function recenter(t) {
    view.quaternion.slerpQuaternions(rotationFrom, identity, t);
    view.scale.setScalar(THREE.MathUtils.lerp(scaleFrom, 1, t));
  }
  function grasp(source, frame, reference) {
    const pose = name => {
      const joint = source.hand.get(name);
      return joint && frame.getJointPose(joint, reference)?.transform.position;
    };
    const wrist = pose('wrist');
    if (!wrist) return null;
    const origin = new THREE.Vector3().copy(wrist);
    // Three curled fingers identify a candidate fist for the two-hand gesture.
    for (const finger of ['middle', 'ring', 'pinky']) {
      const base = pose(`${finger}-finger-phalanx-proximal`), tip = pose(`${finger}-finger-tip`);
      if (!base || !tip) return null;
      const length = origin.distanceTo(base);
      if (length < .03 || origin.distanceTo(tip) / length > (grasps.get(source) ? 1.35 : 1.15)) return null;
    }
    return origin;
  }
  function update(frame, enabled) {
    trackedHands = 0;
    const session = xr.getSession(), reference = xr.getReferenceSpace();
    bind(session);
    markers.visible = Boolean(session && frame && reference);
    for (const marker of markers.children) marker.visible = false;
    if (!markers.visible) { gesture = null; pinches.clear(); grasps.clear(); return; }
    const hands = [], grabbed = [], seen = new Set();
    let markerIndex = 0;
    for (const source of session.inputSources) {
      if (!source.hand || markerIndex >= 4) continue;
      const thumb = source.hand.get('thumb-tip'), index = source.hand.get('index-finger-tip');
      const a = thumb && frame.getJointPose(thumb, reference);
      const b = index && frame.getJointPose(index, reference);
      if (!a || !b) { pinches.delete(source); grasps.delete(source); continue; }
      trackedHands++;
      seen.add(source);
      const tipA = new THREE.Vector3().copy(a.transform.position);
      const tipB = new THREE.Vector3().copy(b.transform.position);
      // Separate press/release thresholds keep noisy fingertip tracking stable.
      const radius = (a.radius || 0) + (b.radius || 0);
      const threshold = pinches.get(source) ? Math.max(.05, radius + .025) : Math.max(.035, radius + .012);
      const pinching = nativePinches.has(source) || tipA.distanceTo(tipB) < threshold;
      pinches.set(source, pinching);
      const grip = grasp(source, frame, reference);
      grasps.set(source, Boolean(grip));
      for (const tip of [tipA, tipB]) {
        const marker = markers.children[markerIndex++];
        marker.visible = true; marker.position.copy(tip);
        marker.material.color.set(enabled && grip ? '#79ffbf' : pinching && enabled ? '#ffbd70' : '#bcefff');
      }
      if (grip) grabbed.push({ source, position: grip });
      // A natural pinch often curls the other three fingers. Keep that pinch
      // available for rotation; only two fists take precedence for resizing.
      if (pinching) hands.push({ source, position: tipA.add(tipB).multiplyScalar(.5) });
    }
    for (const source of nativePinches) if (!Array.from(session.inputSources).includes(source)) nativePinches.delete(source);
    for (const source of pinches.keys()) if (!seen.has(source)) { pinches.delete(source); grasps.delete(source); }
    if (!enabled) { gesture = null; return; }
    const zoomHands = hands.length === 2 ? hands : grabbed.length === 2 ? grabbed : null;
    const zoomKind = hands.length === 2 ? 'pinch' : 'fist';
    if (zoomHands) {
      const distance = zoomHands[0].position.distanceTo(zoomHands[1].position);
      if (distance < .08) { gesture = null; return; }
      if (gesture?.mode !== 'zoom' || gesture.kind !== zoomKind || !zoomHands.every(h => gesture.sources.includes(h.source))) {
        gesture = { mode: 'zoom', kind: zoomKind, sources: zoomHands.map(h => h.source), distance, scale: view.scale.x };
      } else {
        view.scale.setScalar(THREE.MathUtils.clamp(gesture.scale * distance / gesture.distance, .4, maxScale));
      }
    } else {
      // Switching between one-hand rotation and two-hand zoom rebases the gesture.
      if (hands.length !== 1 || grabbed.some(h => h.source !== hands[0].source)) { gesture = null; return; }
      const hand = hands[0];
      if (gesture?.mode !== 'rotate' || gesture.source !== hand.source) {
        gesture = { mode: 'rotate', source: hand.source, position: hand.position };
      } else {
        const delta = hand.position.clone().sub(gesture.position);
        // Rebase after a tracking jump instead of throwing the globe around.
        if (delta.length() < .2) {
          view.rotation.y += delta.x * 3;
          view.rotation.x = THREE.MathUtils.clamp(view.rotation.x - delta.y * 3, -Math.PI / 2, Math.PI / 2);
        }
        gesture.position.copy(hand.position);
      }
    }
  }
  return { update, reset, beginRecenter, recenter,
    getStatus: () => ({ trackedHands, gesture: gesture?.mode || null }) };
}
