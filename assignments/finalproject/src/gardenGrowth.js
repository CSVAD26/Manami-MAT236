import * as THREE from "three";
import { SETTINGS } from "./settings.js";
import { createStem, createTendril, createFlower, createLeaf, createBudOrFruit } from "./gardenShapes.js";

// Seeded randomness makes the same garden reproducible.

export function createSeededRandom(seed) {
  return () => {
    seed |= 0;
    seed = seed + 1831565813 | 0;
    let randomBits = Math.imul(seed ^ seed >>> 15, 1 | seed);
    randomBits = randomBits + Math.imul(randomBits ^ randomBits >>> 7, 61 | randomBits) ^ randomBits;
    return ((randomBits ^ randomBits >>> 14) >>> 0) / 4294967296;
  };
}
// Turn drawing events into growth. Plant geometry is created in gardenShapes.js.

export function createGardenGrowth(gardenView, onGrowthChange = () => {}, { visualSeed } = {}) {
  let random;
  let plantColors;
  let growthPoints;
  let currentTip;
  let growthCounts;
  let drawingDistance;
  let erasingDistance;
  let strokeNumber;
  let stemsInCurrentStroke;
  let hasStarted;
  let isFinished;
  let blossomPositions;
  let stems;
  let idleGrowthCount;
  let bloomRandom;
  let appearanceRandom;
  const rootPosition = new THREE.Vector3(0, -2.25, 0);
  const pickRandom = (array) => array[Math.floor(random() * array.length)];
  const addPlantPart = (part, attachmentPoint, options = {}) => {
    gardenView.add(part, { after: attachmentPoint?.part, attachment: attachmentPoint?.attachment ?? 1, ...options });
    return part;
  };

  function pointOnStem(stem, stemProgress) {
    return { position: stem.curve.getPointAt(stemProgress), part: stem, attachment: stemProgress };
  }

  function addLeaf(attachmentPoint, angle, size = 0.5, color = plantColors.stem) {
    if (growthCounts.leaves >= SETTINGS.growth.maxLeaves) return;
    addPlantPart(createLeaf({ position: attachmentPoint.position, angle, size, color }), attachmentPoint);
    growthCounts.leaves++;
  }

  function addTendril(attachmentPoint = currentTip, scale = 1) {
    if (growthCounts.spirals >= SETTINGS.growth.maxSpirals) return;
    addPlantPart(
      createTendril(
        {
          origin: attachmentPoint.position,
          radius: SETTINGS.spiral.radius * scale * (0.8 + random() * 0.4),
          length: SETTINGS.spiral.length * scale * (0.85 + random() * 0.3),
          turns: SETTINGS.spiral.turns * (0.75 + random() * 0.5),
          side: random() < 0.5 ? -1 : 1,
          color: growthCounts.spirals % 3 ? plantColors.stem : plantColors.detail
        }
      ),
      attachmentPoint
    );
    growthCounts.spirals++;
  }

  function growBranch(attachmentPoint, direction, length, isSecondary = false) {
    if (growthCounts.stems >= SETTINGS.growth.maxStems) return null;
    const start = attachmentPoint.position;
    const { spread, height, depth } = SETTINGS.composition;
    const target = start.clone().addScaledVector(direction.clone().normalize(), length);
    target.x = THREE.MathUtils.clamp(target.x, -spread, spread);
    target.y = THREE.MathUtils.clamp(target.y, -2.45, height);
    target.z = THREE.MathUtils.clamp(target.z, -depth, depth);
    if (target.distanceTo(start) < 0.18) return null;
    const stem = createStem(
      {
        start,
        direction: target.clone().sub(start),
        length: target.distanceTo(start),
        curvature: (random() < 0.5 ? -1 : 1) * SETTINGS.stem.curvature * (0.35 + random() * 0.3),
        thickness: SETTINGS.stem.thickness * (isSecondary ? 0.48 : 1),
        color: isSecondary ? SETTINGS.colors.sage : plantColors.stem
      }
    );
    addPlantPart(stem, attachmentPoint);
    growthCounts.stems++;
    stems.push(stem);
    const end = { position: stem.curve.getPoint(1), part: stem };
    growthPoints.push(end);
    return end;
  }

  function addBranchLeaves(stem, isSecondary = false) {
    // Small, irregularly spaced leaves support the stems rather than tile them.
    let leaves = SETTINGS.composition.leavesPerStem;
    if (isSecondary) {
      leaves = random() < 0.45 ? 1 : 0;
    }
    for (let i = 0; i < leaves; i++) {
      const t = 0.22 + random() * 0.55;
      addLeaf(
        pointOnStem(stem, t),
        (random() < 0.5 ? -1 : 1) * (0.8 + random() * 0.7),
        (isSecondary ? 0.22 : 0.3) + random() * 0.12
      );
    }
  }

  function chooseGrowthPoint() {
    // Branch from the plant's own curves. No drawing positions enter this rule.
    if (!stems.length || random() < 0.35) return pickRandom(growthPoints);
    return pointOnStem(pickRandom(stems), 0.3 + random() * 0.5);
  }

  function extendStem(event = {}) {
    if (growthCounts.stems >= SETTINGS.growth.maxStems) return false;
    // Pick a gentle direction in garden space, not the pointer's screen path.
    const gestureBias = THREE.MathUtils.clamp((event.dx || 0) / Math.max(1, event.distance || 1), -1, 1) * 0.14;
    const angle = (random() - 0.5) * 2.6 + gestureBias;
    const direction = new THREE.Vector3(Math.sin(angle), 0.4 + random() * 0.6, (random() - 0.5) * 0.5);
    if (currentTip.position.y > SETTINGS.composition.height - 0.6) direction.y = -0.2;
    if (Math.abs(currentTip.position.x) > SETTINGS.composition.spread - 0.6) direction.x = -Math.sign(currentTip.position.x) * Math.abs(direction.x);
    const length = SETTINGS.stem.length * (0.8 + random() * 0.4);
    const parent = currentTip, end = growBranch(parent, direction, length);
    if (!end) {
      currentTip = growthPoints[Math.floor(random() * Math.max(1, growthPoints.length / 2))];
      return false;
    }
    currentTip = end;
    stemsInCurrentStroke++;
    addBranchLeaves(end.part);
    // Open flowers during drawing, without waiting for the stroke to end.
    if (stemsInCurrentStroke % 2 === 1) tryAddFlower(pointOnStem(end.part, 0.48), { isFocal: growthCounts.flowers === 0 });
    return true;
  }

  function tryAddFlower(attachmentPoint, { keepPartlyClosed = false, isFocal = false } = {}) {
    if (growthCounts.flowers >= SETTINGS.growth.maxFlowers) return;
    // Keep the first bloom prompt, then leave more room for the flowing stems.
    if (growthCounts.flowers > 0 && bloomRandom() > SETTINGS.composition.flowerChance) return;
    const scale = isFocal ? 1 : 0.32 + random() * 0.24;
    const size = SETTINGS.flower.size * scale;
    // Try this branch first, then two nearby points. Leave it empty if crowded.
    const candidates = attachmentPoint.part ? [attachmentPoint, pointOnStem(attachmentPoint.part, 0.3), pointOnStem(attachmentPoint.part, 0.75)] : [attachmentPoint];
    attachmentPoint = candidates.find(
      (candidate) => blossomPositions.every(
        (p) => Math.hypot(p.position.x - candidate.position.x, p.position.y - candidate.position.y) >= (p.size + size) * SETTINGS.composition.flowerSpacing
      )
    );
    if (!attachmentPoint) return;
    // Independent color randomness varies each session without changing stem
    // geometry. Warm colors remain more likely, with soft variations per bloom.
    const palette = [
      plantColors.flowers[0],
      plantColors.flowers[0],
      plantColors.flowers[1],
      plantColors.flowers[1],
      plantColors.accent,
      SETTINGS.colors.ivory,
      SETTINGS.colors.turquoise,
      SETTINGS.colors.periwinkle
    ];
    const color = new THREE.Color(palette[Math.floor(appearanceRandom() * palette.length)]);
    color.offsetHSL(
      (appearanceRandom() - 0.5) * 0.035,
      (appearanceRandom() - 0.5) * 0.1,
      (appearanceRandom() - 0.5) * 0.1
    );
    const forms = ["fan", "folded", "cupped", "star", "rounded"];
    const form = forms[Math.floor(appearanceRandom() * forms.length)];
    const stage = bloomRandom();
    let kind = "flower";
    const canRemainClosed = growthCounts.flowers > 0 && !isFocal;
    if (canRemainClosed && stage >= 0.6) {
      kind = stage < 0.8 ? "bud" : "fruit";
    }
    const orientation = new THREE.Euler((random() - 0.5) * 0.8, (random() - 0.5) * 0.85, random() * Math.PI * 2);
    let part;
    let bloomTarget = 1;
    if (kind === "flower") {
      part = createFlower({
        position: attachmentPoint.position,
        orientation,
        form,
        size,
        curvature: SETTINGS.flower.curvature * scale,
        color,
        random: appearanceRandom,
      });
      bloomTarget = keepPartlyClosed
        ? SETTINGS.growth.budBloomTarget
        : SETTINGS.growth.bloomTarget;
    } else {
      part = createBudOrFruit({ position: attachmentPoint.position, orientation, size, color, kind });
    }
    addPlantPart(part, attachmentPoint, { target: bloomTarget, delay: 0.05 });
    blossomPositions.push({ position: attachmentPoint.position.clone(), size });
    growthCounts.flowers++;
  }

  function growFlowerCluster(attachmentPoint = currentTip, hasFocalFlower = false) {
    if (!attachmentPoint.part) {
      if (!stems.length) return;
      attachmentPoint = pointOnStem(pickRandom(stems), 0.5);
    }
    tryAddFlower(
      pointOnStem(attachmentPoint.part, 0.62),
      { isFocal: hasFocalFlower, keepPartlyClosed: !hasFocalFlower }
    );
    for (let i = 0; i < SETTINGS.composition.secondaryBranches; i++) {
      const parent = pointOnStem(attachmentPoint.part, 0.22 + random() * 0.58);
      const angle = (random() - 0.5) * Math.PI * 1.7;
      const direction = new THREE.Vector3(Math.sin(angle), Math.cos(angle) * 0.65 + 0.25, (random() - 0.5) * 0.9);
      const end = growBranch(parent, direction, 0.65 + random() * 0.45, true);
      if (!end) continue;
      addBranchLeaves(end.part, true);
      tryAddFlower(pointOnStem(end.part, 0.58), { keepPartlyClosed: true });
      if (i === 0) addTendril(pointOnStem(end.part, 0.6), 0.72);
    }
  }
  const growthActions = {
    growFromDrawing(event) {
      drawingDistance += event.distance;
      // Limit sudden event bursts while accounting for ordinary pointer travel.
      let added = 0;
      while (drawingDistance >= SETTINGS.growth.distancePerStem && added < 3) {
        drawingDistance -= SETTINGS.growth.distancePerStem;
        extendStem(event);
        added++;
      }
    },
    growPauseTendril() {
      addTendril();
    },
    growWhileIdle() {
      if (!hasStarted) return;
      // Existing buds keep opening, including when the geometry budget is full.
      // Idle shoots do not change the user's drawing tip or stroke segment count.
      gardenView.nurture?.(SETTINGS.growth.idleBloomStep);
      if (idleGrowthCount++ % 2 === 0) growthActions.growBudBranch();
      else addTendril(chooseGrowthPoint(), 0.65);
    },
    growBudBranch() {
      const end = growBranch(currentTip, new THREE.Vector3(strokeNumber % 2 ? -1 : 1, 0.4, 0.25), 0.65, true);
      if (end) {
        addLeaf(pointOnStem(end.part, 0.4), -0.7, 0.32);
        tryAddFlower(end, { keepPartlyClosed: true });
      }
    },
    finishDrawingStroke(event) {
      if (event.tool === "eraser") return;
      // Even a tap has a connected gesture and a supporting cluster.
      if (!stemsInCurrentStroke) extendStem();
      if (stemsInCurrentStroke === 1) extendStem();
      growFlowerCluster(currentTip, strokeNumber > 1 && (strokeNumber - 1) % SETTINGS.composition.focalEvery === 0);
    },
    growAlternativeBranch() {
      if (!hasStarted) return;
      const parent = chooseGrowthPoint();
      const end = growBranch(parent, new THREE.Vector3(strokeNumber % 2 ? -1 : 1, 0.65, -0.4), 0.95, true);
      if (end) {
        addBranchLeaves(end.part, true);
        addTendril(end, 0.75);
      }
    },
    growFromErasing(event) {
      erasingDistance += event.distance || 0;
      if (erasingDistance < 38 && event.distance !== 0) return;
      erasingDistance = 0;
      // Quiet descending rootlets use the same curve primitive. Erasing changes
      // the character of growth without creating extra focal flowers.
      const parent = growthPoints[Math.floor(random() * Math.max(1, growthPoints.length * 0.45))];
      const end = growBranch(parent, new THREE.Vector3((random() - 0.5) * 1.4, -0.7, -0.6), 0.55, true);
      if (end) addLeaf(end, (random() - 0.5) * 2, 0.24, "#527d72");
    }
  };

  function reset() {
    gardenView.clear();
    random = createSeededRandom(SETTINGS.growth.seed);
    bloomRandom = createSeededRandom(SETTINGS.growth.seed ^ 45312);
    appearanceRandom = createSeededRandom(visualSeed ?? Math.floor(Math.random() * 4294967296));
    plantColors = pickRandom(SETTINGS.colorFamilies);
    growthPoints = [{ position: rootPosition.clone(), part: null }];
    currentTip = growthPoints[0];
    growthCounts = { stems: 0, flowers: 0, spirals: 0, leaves: 0 };
    drawingDistance = 0;
    erasingDistance = 0;
    strokeNumber = 0;
    stemsInCurrentStroke = 0;
    hasStarted = false;
    isFinished = false;
    blossomPositions = [];
    stems = [];
    idleGrowthCount = 0;
    addLeaf(currentTip, -0.62, 0.23);
    addLeaf(currentTip, 0.65, 0.2);
  }
  reset();
  return {
    reset,
    handle(event) {
      if (isFinished) return;
      if (event.type === "strokeStart") {
        hasStarted = true;
        strokeNumber++;
        stemsInCurrentStroke = 0;
        drawingDistance = 0;
        if (growthPoints.length > 3) currentTip = chooseGrowthPoint();
        return;
      }
      const response = SETTINGS.mapping[event.type];
      if (response && growthActions[response]) {
        growthActions[response](event);
        onGrowthChange(event.type, { ...growthCounts });
      }
    },
    finish() {
      if (isFinished) return;
      isFinished = true;
      gardenView.finish();
    },
    getCounts() {
      return { ...growthCounts };
    }
  };
}
