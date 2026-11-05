import * as THREE from './vendor/three.module.js';

export function createWorldTexture(land, width = 2048) {
  const height = width / 2;
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const c = canvas.getContext('2d');
  c.fillStyle = '#02070e'; c.fillRect(0, 0, width, height);
  c.strokeStyle = '#0a1620'; c.lineWidth = width / 2048;
  for (let x = 0; x <= width; x += width / 24) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, height); c.stroke(); }
  for (let y = 0; y <= height; y += height / 12) { c.beginPath(); c.moveTo(0, y); c.lineTo(width, y); c.stroke(); }
  c.fillStyle = '#0c1c25'; c.strokeStyle = '#24424d';
  for (const feature of land.features) {
    const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const polygon of polygons) {
      c.beginPath();
      for (const ring of polygon) {
        ring.forEach(([lon, lat], i) => {
          const x = (lon + 180) / 360 * width, y = (90 - lat) / 180 * height;
          if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
        });
        c.closePath();
      }
      c.fill('evenodd'); c.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
