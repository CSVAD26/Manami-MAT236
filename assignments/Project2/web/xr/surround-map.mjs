import * as THREE from '../vendor/three.module.js';
import { createWorldTexture } from '../world-texture.mjs';
import { createDailyCloud } from '../daily-cloud.mjs';

export const MAP_RADIUS = 5.2;
// Scaling a sphere about the viewer preserves every visual angle. Move its
// centre too, so the forward map actually grows; keep the viewer inside it.
export function surroundZoomOffset(scale) {
  return MAP_RADIUS * scale * THREE.MathUtils.clamp(1 - 1 / (scale * scale), -.8, .8);
}
export function mapPoint(lat, lon, radius = MAP_RADIUS) {
  const phi = THREE.MathUtils.degToRad(lat), angle = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(Math.cos(phi) * Math.sin(angle), Math.sin(phi), -Math.cos(phi) * Math.cos(angle)).multiplyScalar(radius);
}
export function mapBasis(lat, lon) {
  const position = mapPoint(lat, lon), angle = THREE.MathUtils.degToRad(lon);
  const normal = position.clone().normalize().negate();
  const east = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
  return { position, normal, east, north: new THREE.Vector3().crossVectors(normal, east).normalize() };
}
export function focusRotation(lat, lon, heading = 0) {
  const x = new THREE.Vector3(1,0,0), y = new THREE.Vector3(0,1,0);
  return new THREE.Quaternion().setFromAxisAngle(y, heading)
    .multiply(new THREE.Quaternion().setFromAxisAngle(x, -THREE.MathUtils.degToRad(lat)))
    .multiply(new THREE.Quaternion().setFromAxisAngle(y, THREE.MathUtils.degToRad(lon)));
}
export function insideSphereGeometry() {
  const geometry = new THREE.SphereGeometry(MAP_RADIUS, 128, 64);
  geometry.scale(-1, 1, 1); geometry.rotateY(-Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}
export function routePoints(from, to) {
  const start = mapPoint(...from, 1), end = mapPoint(...to, 1);
  const axis = new THREE.Vector3().crossVectors(start, end);
  if (axis.lengthSq() < 1e-12) axis.crossVectors(start, Math.abs(start.y) > .9 ? new THREE.Vector3(1,0,0) : new THREE.Vector3(0,1,0));
  axis.normalize();
  const angle = start.angleTo(end);
  return Array.from({length:65}, (_, i) => {
    const t = i / 64;
    return start.clone().applyAxisAngle(axis, angle * t).multiplyScalar(MAP_RADIUS - .08 - .3 * Math.sin(Math.PI * t));
  });
}
export function createSurroundMap(data, land, cityPoints, glow) {
  const group = new THREE.Group(), routes = [], pins = [];
  const material = new THREE.MeshBasicMaterial({ map: createWorldTexture(land, 4096), toneMapped: false });
  group.add(new THREE.Mesh(insideSphereGeometry(), material));
  for (let i = 1; i < data.locations.length; i++) {
    const from = data.locations[i - 1], to = data.locations[i];
    if (!cityPoints[from.city] || !cityPoints[to.city] || from.city === to.city) continue;
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(routePoints(cityPoints[from.city], cityPoints[to.city])),
      new THREE.LineBasicMaterial({ color: '#78d9ed', transparent: true, opacity: .4 }));
    line.visible = false; group.add(line); routes.push({ line, date: to.start_date });
  }
  for (const [city, point] of Object.entries(cityPoints)) {
    const pin = new THREE.Mesh(new THREE.SphereGeometry(.025, 10, 8), new THREE.MeshBasicMaterial({ color: '#b8efff' }));
    pin.position.copy(mapPoint(...point, MAP_RADIUS - .05)); pin.visible = false; group.add(pin);
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 96;
    const c = canvas.getContext('2d'); c.font = '400 36px system-ui'; c.textAlign = 'center';
    c.fillStyle = '#b8d5e4'; c.fillText(city, 256, 60);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
    label.position.copy(mapPoint(...point, MAP_RADIUS - .45)); label.position.y += .35;
    // Labels near Japan are staggered; pins and listening anchors keep true coordinates.
    if (city === 'Osaka') label.position.y -= .65;
    if (city === 'Hyogo') label.position.y += .25;
    label.scale.set(.65, .65 * 96 / 512, 1); label.visible = false; group.add(label);
    pins.push({ city, pin, label, date: data.locations.find(p => p.city === city)?.start_date });
  }
  const cloud = createDailyCloud(data, cityPoints, MAP_RADIUS, glow, 30000, { basis: mapBasis, sizeScale: 4, converge: true });
  group.add(cloud.group);
  let city = '', heading = 0, began = -Infinity;
  const fromRotation = new THREE.Quaternion(), targetRotation = new THREE.Quaternion();
  function setDate(date, place, seconds, instant = false) {
    const visible = routes.filter(route => route.date <= date), latest = visible.at(-1);
    for (const route of routes) {
      route.line.visible = route.date <= date;
      route.line.material.opacity = route === latest ? .7 : .2;
    }
    for (const item of pins) {
      item.pin.visible = item.label.visible = Boolean(item.date && item.date <= date);
      item.pin.scale.setScalar(item.city === place?.city ? 1.6 : 1);
    }
    if (!cityPoints[place?.city]) return false;
    if (place.city === city && !instant) return false;
    const point = cityPoints[place.city];
    fromRotation.copy(group.quaternion);
    targetRotation.copy(focusRotation(point[0], point[1], heading));
    began = !city || instant ? -Infinity : seconds;
    city = place.city;
    if (instant || began === -Infinity) group.quaternion.copy(targetRotation);
    return true;
  }
  return {
    group, cloud, setDate,
    setHeading(value) { heading = value; },
    update(seconds) {
      const t = THREE.MathUtils.smoothstep((seconds - began) / 4.5, 0, 1);
      group.quaternion.slerpQuaternions(fromRotation, targetRotation, t);
      return t;
    },
  };
}
