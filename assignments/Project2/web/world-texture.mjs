import * as THREE from './vendor/three.module.js';
import { createMapCanvas } from './map-canvas.mjs';

export function createWorldTexture(land, width = 2048) {
  const texture = new THREE.CanvasTexture(createMapCanvas(land, width));
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
