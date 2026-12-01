import * as THREE from "three";
import { SETTINGS } from "./settings.js";

// Draw flowers after the structure with a fresh depth buffer. They stay above
// stems/leaves, while depth testing still gives their own petals real volume.
// The same path is used for the live view and PNG export.

export function renderGardenLayers(renderer, threeScene, camera) {
  const originalMask = camera.layers.mask, originalAutoClear = renderer.autoClear;
  renderer.autoClear = false;
  try {
    renderer.clear();
    camera.layers.set(0);
    renderer.render(threeScene, camera);
    renderer.clearDepth();
    camera.layers.set(1);
    renderer.render(threeScene, camera);
  } finally {
    camera.layers.mask = originalMask;
    renderer.autoClear = originalAutoClear;
  }
}
// Pure animation helpers let us test the parent → child timing without WebGL.
// Parents precede children in the parts array, as they do in the growth engine.

export function prepareFinalBloom(parts) {
  const byPart = /* @__PURE__ */ new Map();
  parts.forEach((item) => {
    item.finishFrom = item.part.progress;
    const parent = byPart.get(item.after);
    item.finishSlot = parent && item.after.progress < item.attachment ? parent.finishSlot + (item.attachment - item.after.progress) / (1 - item.after.progress) : 0;
    byPart.set(item.part, item);
  });
  // A gentle upward wave separates flowers even when their stems are already
  // complete. Retain the parent schedule for every connected part.
  const flowers = parts.filter((item) => item.part.kind === "flower");
  if (flowers.length > 1) {
    const ys = flowers.map((item) => item.part.mesh.position.y);
    const low = Math.min(...ys), range = Math.max(0.01, Math.max(...ys) - low);
    for (const item of flowers) item.finishSlot += 0.2 + (item.part.mesh.position.y - low) / range * 0.65;
  }
  return Math.max(1, ...parts.map((item) => item.finishSlot + 1));
}

export function advanceGrowth(parts, elapsed, { finishing = false, finishStart = 0, finishSlots = 1 } = {}) {
  for (const item of parts) {
    const { part, target, after, attachment } = item;
    if (item.start === null && (!after || after.progress >= attachment)) item.start = elapsed + item.delay;
    let p = THREE.MathUtils.clamp((elapsed - (item.start ?? Infinity)) / part.duration, 0, 1);
    const from = item.from ?? 0;
    let progress = from + (target - from) * p * p * (3 - 2 * p);
    if (finishing) {
      const final = THREE.MathUtils.clamp((elapsed - finishStart) / SETTINGS.growth.finishDuration, 0, 1);
      p = THREE.MathUtils.clamp(final * finishSlots - item.finishSlot, 0, 1);
      progress = item.finishFrom + (1 - item.finishFrom) * p * p * (3 - 2 * p);
    }
    part.update(progress);
  }
}
// Retarget a partially opened bud from its CURRENT state. Increasing its
// target directly would jump a finished animation straight to the new size.

export function nurtureFlowers(parts, elapsed, amount) {
  for (const item of parts) {
    if (!item.part.foreground || item.part.kind && item.part.kind !== "flower" || item.target >= SETTINGS.growth.bloomTarget || item.part.progress <= 0) continue;
    item.from = item.part.progress;
    item.target = Math.min(SETTINGS.growth.bloomTarget, item.target + amount);
    item.start = elapsed;
  }
}

export function createGardenView(canvasContainer) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, SETTINGS.scene.maxPixelRatio));
  renderer.setClearColor(SETTINGS.background);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = SETTINGS.scene.exposure;
  renderer.domElement.setAttribute(
    "aria-label",
    "A growing botanical picture with curved surfaces, light, and depth, viewed from the front."
  );
  canvasContainer.appendChild(renderer.domElement);
  const threeScene = new THREE.Scene();
  const plantGroup = new THREE.Group();
  threeScene.add(plantGroup);
  // A fixed front-facing orthographic camera makes this a dimensional picture,
  // not an object to orbit. Depth still supplies curved surfaces and shading.
  const camera = new THREE.OrthographicCamera(-3.5, 3.5, 3.5, -3.5, 0.1, 100);
  camera.position.set(0, 0, 20);
  const cameraCenter = new THREE.Vector3(0, -0.15, 0);
  let aspect = 1, cameraHalfHeight = 3.5;

  function updateCamera() {
    camera.left = -cameraHalfHeight * aspect;
    camera.right = cameraHalfHeight * aspect;
    camera.top = cameraHalfHeight;
    camera.bottom = -cameraHalfHeight;
    camera.position.set(cameraCenter.x, cameraCenter.y, 20);
    camera.lookAt(cameraCenter.x, cameraCenter.y, 0);
    camera.updateProjectionMatrix();
  }
  updateCamera();
  threeScene.add(new THREE.HemisphereLight("#e0f4ef", "#182e29", 1.35));
  const key = new THREE.DirectionalLight("#ffe7cd", 2.6);
  key.position.set(-3, 5, 7);
  threeScene.add(key);
  const rim = new THREE.DirectionalLight("#9ad4e0", 2.1);
  rim.position.set(4, 2, -4);
  threeScene.add(rim);
  const fill = new THREE.DirectionalLight("#dab7cd", 0.6);
  fill.position.set(2, -1, 4);
  threeScene.add(fill);
  threeScene.traverse((node) => {
    if (node.isLight) node.layers.enable(1);
  });
  let parts = [], elapsed = 0, lastFrameTime = performance.now(), finishing = false, finishStart = 0;
  let targetCameraFrame = null, animationFrameId, backgroundTimerId, onFrame = () => {
  }, resolveFinishedBloom;
  let finishSlots = 1;

  function resize() {
    const rect = canvasContainer.getBoundingClientRect();
    renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height));
    aspect = Math.max(0.01, rect.width / rect.height);
    updateCamera();
    reframe();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvasContainer);

  function reframe() {
    plantGroup.updateMatrixWorld(true);
    // Full geometries, including hidden tube segments, give the final bounds.
    // Temporarily use full-size flowers so closed buds also fit when they open.
    const states = parts.map(({ part }) => part.progress);
    parts.forEach(({ part }) => part.update(1));
    plantGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(plantGroup);
    parts.forEach(({ part }, i) => part.update(states[i]));
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const height = Math.max(3.4, size.y), width = Math.max(2.8, size.x);
    center.z = 0;
    targetCameraFrame = { center, cameraHalfHeight: Math.max(height / 2, width / (2 * aspect)) * SETTINGS.scene.margin };
  }

  function clear() {
    const geometries = /* @__PURE__ */ new Set(), materials = /* @__PURE__ */ new Set();
    plantGroup.traverse((node) => {
      if (node.geometry) geometries.add(node.geometry);
      if (node.material) (Array.isArray(node.material) ? node.material : [node.material]).forEach((m) => materials.add(m));
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    plantGroup.clear();
    parts = [];
    finishing = false;
    elapsed = 0;
    plantGroup.rotation.set(0, 0, 0);
    if (resolveFinishedBloom) {
      resolveFinishedBloom();
      resolveFinishedBloom = null;
    }
    cameraCenter.set(0, -0.15, 0);
    cameraHalfHeight = 3.5;
    targetCameraFrame = null;
    updateCamera();
  }

  function render(time) {
    // Animation duration follows real time even after a throttled/background
    // frame. Only the framing interpolation is capped for visual stability.
    const elapsedFrameSeconds = Math.max(0, (time - lastFrameTime) / 1000);
    const cameraFrameSeconds = Math.min(document.hidden ? 0.5 : 0.05, elapsedFrameSeconds);
    lastFrameTime = time;
    elapsed += elapsedFrameSeconds;
    onFrame();
    advanceGrowth(parts, elapsed, { finishing, finishStart, finishSlots });
    if (targetCameraFrame) {
      const a = 1 - Math.exp(-cameraFrameSeconds * 3);
      cameraCenter.lerp(targetCameraFrame.center, a);
      cameraHalfHeight = THREE.MathUtils.lerp(cameraHalfHeight, targetCameraFrame.cameraHalfHeight, a);
      updateCamera();
      if (cameraCenter.distanceTo(targetCameraFrame.center) < 0.01 && Math.abs(cameraHalfHeight - targetCameraFrame.cameraHalfHeight) < 0.01) targetCameraFrame = null;
    }
    renderGardenLayers(renderer, threeScene, camera);
    if (finishing && elapsed - finishStart >= SETTINGS.growth.finishDuration && resolveFinishedBloom) {
      resolveFinishedBloom();
      resolveFinishedBloom = null;
    }
    scheduleFrame();
  }

  function scheduleFrame() {
    // Safari suspends RAF in occluded windows. Keep slow real-time growth and
    // Finish alive there, while visible canvases retain smooth RAF rendering.
    if (document.hidden) backgroundTimerId = setTimeout(() => render(performance.now()), 500);
    else animationFrameId = requestAnimationFrame(render);
  }

  function visibilityChanged() {
    cancelAnimationFrame(animationFrameId);
    clearTimeout(backgroundTimerId);
    scheduleFrame();
  }
  document.addEventListener("visibilitychange", visibilityChanged);
  scheduleFrame();
  return {
    get time() {
      return elapsed;
    },
    set onFrame(fn) {
      onFrame = fn;
    },
    add(part, { target = 1, delay = 0, after = null, attachment = 1 } = {}) {
      if (part.foreground) part.mesh.traverse((node) => node.layers.set(1));
      plantGroup.add(part.mesh);
      part.update(0);
      parts.push({ part, target, start: after ? null : elapsed + delay, delay, after, attachment });
      if (parts.length % 12 === 0 || parts.length === 3) reframe();
    },
    clear,
    reframe,
    nurture(amount) {
      if (!finishing) nurtureFlowers(parts, elapsed, amount);
    },
    finish() {
      finishing = true;
      finishStart = elapsed;
      finishSlots = prepareFinalBloom(parts);
      reframe();
    },
    whenFinished() {
      return new Promise((resolve) => {
        resolveFinishedBloom = resolve;
      });
    },
    completeStudy() {
      // Deterministic still-study view for visual comparisons, including when a
      // background browser suspends requestAnimationFrame. Real sessions use RAF.
      if (!finishing) return;
      elapsed = finishStart + SETTINGS.growth.finishDuration;
      advanceGrowth(parts, elapsed, { finishing, finishStart, finishSlots });
      resize();
      if (targetCameraFrame) {
        cameraCenter.copy(targetCameraFrame.center);
        cameraHalfHeight = targetCameraFrame.cameraHalfHeight;
        targetCameraFrame = null;
        updateCamera();
      }
      renderGardenLayers(renderer, threeScene, camera);
    },
    exportPNG() {
      renderGardenLayers(renderer, threeScene, camera);
      const link = document.createElement("a");
      link.download = "the-covert-garden.png";
      link.href = renderer.domElement.toDataURL("image/png");
      link.click();
    },
    dispose() {
      cancelAnimationFrame(animationFrameId);
      clearTimeout(backgroundTimerId);
      document.removeEventListener("visibilitychange", visibilityChanged);
      resizeObserver.disconnect();
      clear();
      renderer.dispose();
    },
    // Read-only inspection for the preview and geometry checks.
    get objectCount() {
      return parts.length;
    }
  };
}
