import * as THREE from "three";
import { SETTINGS } from "./settings.js";

// Plant geometry. Growth rules live in gardenGrowth.js; rendering lives in gardenView.js.
// Stems
// A tube is built once. Revealing complete index rings extends its tip without
// scaling the whole stem or reallocating geometry on every animation frame.

export function createTube(curve, {
  thickness = SETTINGS.stem.thickness,
  color = "#507C70",
  duration = SETTINGS.growth.stemDuration,
  segments = SETTINGS.stem.segments
} = {}) {
  const geometry = new THREE.TubeGeometry(curve, segments, thickness, SETTINGS.stem.radialSegments, false);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.1 });
  const mesh = new THREE.Mesh(geometry, material);
  const total = geometry.index.count;
  geometry.setDrawRange(0, 0);
  return {
    mesh,
    curve,
    duration,
    progress: 0,
    update(progress) {
      this.progress = Math.min(1, progress);
      const rings = Math.floor(segments * this.progress);
      geometry.setDrawRange(0, Math.min(total, rings * SETTINGS.stem.radialSegments * 6));
    }
  };
}

export function createStem({
  start,
  direction,
  length = SETTINGS.stem.length,
  curvature = SETTINGS.stem.curvature,
  thickness,
  color
}) {
  const end = start.clone().addScaledVector(direction.clone().normalize(), length);
  const bend = new THREE.Vector3(-direction.y, direction.x, 0).normalize().multiplyScalar(curvature * length);
  const firstControlPoint = start.clone().lerp(end, 0.32).add(bend);
  const secondControlPoint = start.clone().lerp(end, 0.72).addScaledVector(bend, 0.6);
  secondControlPoint.z += length * 0.17;
  const curve = new THREE.CubicBezierCurve3(start, firstControlPoint, secondControlPoint, end);
  return createTube(curve, { thickness, color });
}
// Tendrils

export function createTendril({
  origin,
  radius = SETTINGS.spiral.radius,
  turns = SETTINGS.spiral.turns,
  length = SETTINGS.spiral.length,
  duration = SETTINGS.spiral.duration,
  side = 1,
  color = "#81BFC5"
}) {
  const points = [];
  for (let sampleIndex = 0; sampleIndex <= 100; sampleIndex++) {
    const curveProgress = sampleIndex / 100;
    const angle = curveProgress * turns * Math.PI * 2;
    const coilRadius = radius * (1 - 0.8 * curveProgress);
    // A rising helix curls inward; subtract its initial offset to meet the stem.
    points.push(
      new THREE.Vector3(
        origin.x + side * (radius - Math.cos(angle) * coilRadius),
        origin.y + Math.sin(angle) * coilRadius + curveProgress * length,
        origin.z + Math.sin(curveProgress * Math.PI) * 0.16
      )
    );
  }
  return createTube(new THREE.CatmullRomCurve3(points), { thickness: 0.012, color, duration, segments: 100 });
}
// Flowers, leaves, buds, and fruits
// One parametric surface for petals AND leaves. t travels root → tip; u spans
// both sides of the midrib. A sine envelope tapers the outline at both ends.

export function createPetalGeometry({
  length = 0.7,
  width = 0.29,
  curvature = 0.38,
  cup = 0.16,
  ripple = 0.025,
  roundness = 0.6,
  edgeWave = 0,
  edgeCurl = 0,
  fold = 0,
  skew = 0.07,
  rootColor = null,
  tipColor = null
} = {}) {
  const { segments, across } = SETTINGS.flower;
  const positions = [], colors = [], indices = [];
  const rootTint = rootColor ? new THREE.Color(rootColor) : null;
  const tipTint = tipColor ? new THREE.Color(tipColor) : null;
  const tint = new THREE.Color();
  for (let lengthStep = 0; lengthStep <= segments; lengthStep++) {
    const lengthProgress = lengthStep / segments;
    for (let widthStep = 0; widthStep <= across; widthStep++) {
      const widthPosition = 2 * widthStep / across - 1;
      const envelope = Math.pow(Math.sin(Math.PI * lengthProgress), roundness);
      const edge = 1 + edgeWave * Math.sin(lengthProgress * Math.PI * 3 + widthPosition * 1.3) * lengthProgress * lengthProgress;
      const x = widthPosition * width * envelope * (0.55 + 0.45 * lengthProgress) * edge + length * skew * Math.sin(Math.PI * lengthProgress) * lengthProgress;
      const y = lengthProgress * length;
      const curl = edgeCurl * Math.pow(Math.sin(Math.PI * lengthProgress), 0.5) * lengthProgress * lengthProgress * (0.4 + 0.6 * widthPosition * widthPosition);
      const z = curvature * lengthProgress * lengthProgress + cup * Math.sin(Math.PI * lengthProgress) * widthPosition * widthPosition + ripple * Math.sin(lengthProgress * 4 * Math.PI + widthPosition) * widthPosition * widthPosition + curl + fold * Math.sin(Math.PI * lengthProgress) * Math.sin(widthPosition * Math.PI) * widthPosition;
      positions.push(x, y, z);
      // Soft variation at the midrib and edge catches the studio lighting.
      const shade = 0.5 + 0.5 * Math.sin(Math.PI * lengthProgress * 0.57);
      if (rootTint && tipTint) {
        tint.copy(rootTint).lerp(tipTint, Math.pow(lengthProgress, 0.8)).multiplyScalar(shade);
        colors.push(tint.r, tint.g, tint.b);
      } else colors.push(shade, shade * (0.92 + lengthProgress * 0.08), shade * (0.9 + lengthProgress * 0.1));
      if (lengthStep < segments && widthStep < across) {
        const topLeftVertex = lengthStep * (across + 1) + widthStep, bottomLeftVertex = topLeftVertex + across + 1;
        indices.push(
          topLeftVertex,
          bottomLeftVertex,
          topLeftVertex + 1,
          bottomLeftVertex,
          bottomLeftVertex + 1,
          topLeftVertex + 1
        );
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
export const FLOWER_FORMS = Object.freeze({
  rounded: {
    petals: 5,
    length: 1,
    width: 1,
    roundness: 0.45,
    cup: 0.11,
    curvature: 1,
    openTilt: 0,
    edgeWave: 0.12
  },
  star: {
    petals: 8,
    length: 0.95,
    width: 0.46,
    roundness: 0.85,
    cup: 0.07,
    curvature: 0.65,
    openTilt: -0.08,
    edgeWave: 0.06
  },
  cupped: {
    petals: 6,
    length: 0.9,
    width: 0.86,
    roundness: 0.35,
    cup: 0.22,
    curvature: 1.35,
    openTilt: 0.36,
    edgeWave: 0.1
  },
  fan: {
    petals: 4,
    length: 1.15,
    width: 1.08,
    roundness: 0.32,
    cup: 0.19,
    curvature: 1.1,
    openTilt: 0.12,
    edgeWave: 0.2
  },
  folded: {
    petals: 7,
    length: 1.08,
    width: 0.66,
    roundness: 0.55,
    cup: 0.27,
    curvature: 1.45,
    openTilt: 0.18,
    edgeWave: 0.18
  }
});

export function createFlower({
  position,
  orientation = new THREE.Euler(-0.12, 0.1, 0),
  form = "rounded",
  petalCount,
  size = SETTINGS.flower.size,
  curvature = SETTINGS.flower.curvature,
  color = "#F3A7B5",
  bloomProgress = 0,
  random = Math.random
}) {
  const profile = FLOWER_FORMS[form] ?? FLOWER_FORMS.rounded;
  petalCount ??= profile.petals;
  const mesh = new THREE.Group();
  mesh.position.copy(position);
  mesh.rotation.copy(orientation);
  const petals = [];
  for (let ring = 0; ring < SETTINGS.flower.layers; ring++) {
    const factor = 1 - ring * 0.34;
    const tint = new THREE.Color(color).lerp(new THREE.Color("#f5c6b0"), ring * 0.1);
    const material = new THREE.MeshPhysicalMaterial(
      {
        color: "#ffffff",
        vertexColors: true,
        side: THREE.DoubleSide,
        roughness: SETTINGS.flower.roughness,
        metalness: 0,
        sheen: 0.25,
        sheenColor: new THREE.Color(color),
        sheenRoughness: 0.8,
        clearcoat: SETTINGS.flower.clearcoat
      }
    );
    for (let i = 0; i < petalCount; i++) {
      const pivot = new THREE.Group();
      const variation = (random() - 0.5) * SETTINGS.flower.irregularity;
      const lobe = 1 + Math.cos(i / petalCount * Math.PI * 2 - 0.7) * 0.18;
      const geometry = createPetalGeometry({
        length: size * factor * profile.length * lobe * (0.86 + random() * 0.3),
        width: SETTINGS.flower.width * size / SETTINGS.flower.size * factor * profile.width * (0.78 + random() * 0.42),
        curvature: curvature * factor * profile.curvature * (0.75 + random() * 0.5),
        cup: size * profile.cup,
        ripple: size * 0.035,
        roundness: profile.roundness,
        edgeWave: profile.edgeWave,
        edgeCurl: size * SETTINGS.flower.edgeCurl * (0.7 + random() * 0.6),
        fold: size * (form === "folded" ? 0.24 : 0.08),
        skew: (random() - 0.35) * 0.22,
        rootColor: tint.clone().multiplyScalar(0.65),
        tipColor: tint.clone().lerp(new THREE.Color(SETTINGS.colors.ivory), 0.2)
      });
      pivot.rotation.z = i / petalCount * Math.PI * 2 + ring * Math.PI / petalCount + variation;
      const petal = new THREE.Mesh(geometry, material);
      // Keep one shared surface, with small differences in spread and length.
      // These make a relaxed opening without disturbing the branch structure.
      petal.scale.set(1 + variation * 0.8, 1 - variation, 1 + variation);
      petal.position.y = size * 0.045;
      petal.position.z = ring * size * 0.04;
      pivot.add(petal);
      mesh.add(pivot);
      petals.push({ petal, ring, variation, delay: i / petalCount * 0.12 + ring * 0.06 });
    }
  }
  // A domed receptacle and a small spiral of stamens make the center botanical.
  const center = new THREE.Group();
  const pollen = new THREE.MeshStandardMaterial({ color: "#E7A049", roughness: 0.65 });
  const receptacle = new THREE.Mesh(new THREE.SphereGeometry(size * 0.11, 16, 10), pollen);
  receptacle.scale.z = 0.6;
  receptacle.position.z = size * 0.13;
  center.add(receptacle);
  const bead = new THREE.SphereGeometry(size * 0.017, 6, 5);
  // All pollen beads share one draw call. Their transforms stay fixed while
  // the containing flower blooms, so no instance updates are needed per frame.
  const count = 72;
  const stamens = new THREE.InstancedMesh(bead, pollen, count);
  const transform = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = i * 2.399963, r = size * 0.12 * Math.sqrt(i / count);
    transform.position.set(Math.cos(a) * r, Math.sin(a) * r, size * (0.17 + 0.05 * (1 - r / size) + Math.sin(i * 1.7) * 9e-3));
    transform.updateMatrix();
    stamens.setMatrixAt(i, transform.matrix);
  }
  center.add(stamens);
  mesh.add(center);
  const flower = {
    mesh,
    form,
    kind: "flower",
    foreground: true,
    progress: 0,
    duration: SETTINGS.growth.bloomDuration,
    update(progress) {
      this.progress = THREE.MathUtils.clamp(progress, 0, 1);
      const p = this.progress;
      mesh.visible = p > 1e-3;
      // A visible folded bud unfolds its surfaces instead of merely inflating.
      const growth = p * p * (3 - 2 * p);
      mesh.scale.setScalar(0.42 + 0.58 * growth);
      for (const { petal, variation, delay } of petals) {
        const t = THREE.MathUtils.clamp((p - delay) / (1 - delay), 0, 1);
        const opening = t * t * (3 - 2 * t);
        petal.rotation.x = (1 - opening) * 1.42 + (profile.openTilt + variation) * opening;
        petal.scale.set(
          (1 + variation * 0.8) * (0.28 + 0.72 * Math.pow(opening, 1.7)),
          (1 - variation) * (0.76 + 0.24 * opening),
          1 + variation
        );
        petal.position.y = size * (0.015 + 0.03 * opening);
      }
      const centerReveal = THREE.MathUtils.clamp((p - 0.28) / 0.72, 0, 1);
      center.scale.setScalar(Math.max(0.01, centerReveal * centerReveal * (3 - 2 * centerReveal)));
    }
  };
  flower.update(bloomProgress);
  return flower;
}
// Closed buds and fruits are complete forms, not flowers paused mid-animation.
// Finish grows them to full size while preserving their closed silhouette.

export function createBudOrFruit({ position, size, color, kind = "bud", orientation = new THREE.Euler() }) {
  const mesh = new THREE.Group();
  mesh.position.copy(position);
  mesh.rotation.copy(orientation);
  const bud = kind === "bud";
  const radius = size * (bud ? 0.32 : 0.4), height = size * (bud ? 0.65 : 0.42);
  const geometry = new THREE.SphereGeometry(1, 24, 20);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const angle = Math.atan2(z, x);
    const taper = bud ? 0.83 - y * 0.23 : 1;
    const rib = 1 + (bud ? 0.065 : 0.025) * Math.cos(angle * 5) * (1 - y * y);
    positions.setXYZ(i, x * radius * taper * rib, y * height, z * radius * taper * rib);
  }
  geometry.computeVertexNormals();
  mesh.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.68 })));
  const calyxMaterial = new THREE.MeshStandardMaterial({ color: SETTINGS.colors.sage, side: THREE.DoubleSide, roughness: 0.75 });
  const calyxGeometry = createPetalGeometry({ length: size * 0.48, width: size * 0.085, curvature: size * 0.09, cup: size * 0.03, ripple: 0 });
  for (let i = 0; i < 5; i++) {
    const pivot = new THREE.Group();
    pivot.position.y = -height * 0.82;
    pivot.rotation.y = i * Math.PI * 2 / 5;
    const sepal = new THREE.Mesh(calyxGeometry, calyxMaterial);
    sepal.position.z = radius * 0.35;
    sepal.rotation.x = bud ? 0.35 : 0.95;
    pivot.add(sepal);
    mesh.add(pivot);
  }
  if (!bud) {
    const scar = new THREE.Mesh(
      new THREE.SphereGeometry(size * 0.065, 8, 6),
      new THREE.MeshStandardMaterial({ color: "#80534F", roughness: 0.9 })
    );
    scar.position.y = height;
    scar.scale.y = 0.35;
    mesh.add(scar);
  }
  return {
    mesh,
    kind,
    foreground: true,
    progress: 0,
    duration: SETTINGS.growth.bloomDuration,
    update(p) {
      this.progress = THREE.MathUtils.clamp(p, 0, 1);
      mesh.visible = this.progress > 1e-3;
      mesh.scale.setScalar(Math.max(1e-3, this.progress));
    }
  };
}

export function createLeaf({ position, angle = 0, size = 0.5, color = "#507C70" }) {
  size *= SETTINGS.leaf.scale;
  const mesh = new THREE.Group();
  mesh.position.copy(position);
  mesh.rotation.set(-0.3, 0.35, angle);
  const geometry = createPetalGeometry({ length: size, width: size * 0.23, curvature: size * 0.3, cup: 0.07, ripple: 0.01 });
  mesh.add(
    new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.65, vertexColors: true })
    )
  );
  const midrib = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 20 }, (_, i) => {
    const t = i / 19;
    return new THREE.Vector3(size * 0.07 * Math.sin(Math.PI * t) * t, t * size, size * 0.3 * t * t + 4e-3);
  }));
  mesh.add(
    new THREE.Line(midrib, new THREE.LineBasicMaterial({ color: "#a4bca0", transparent: true, opacity: 0.55 }))
  );
  return { mesh, duration: 1.5, progress: 0, update(p) {
    this.progress = Math.min(1, p);
    mesh.scale.setScalar(Math.max(1e-3, this.progress));
  } };
}
