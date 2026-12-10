import { blend, createCanvasLayer, ink, mix, seededRandom, stageProgress } from "./gardenSurface.js";
import { coolHighlight, drawOpening, fitBloom } from "./gardenPetals.js";

const GARDEN_WIDTH = 1200;
const GARDEN_HEIGHT = 840;
const INITIAL_STEM_COUNT = 3;
const TAU = 2 * Math.PI;
const UPWARD_HEADING = -90;
const CELL_SIZE = 24;
const POCKET_SIZES = [[6, 5], [5, 4], [4, 3], [3, 3], [2, 2]];

// Use headings relative to the bloom axis for the petals below its center.
const LOWER_PETALS = {
  crown: [
    [147, 142, 42, 0.19, 34, 53, 19, 58, 0.74],
    [-166, 88, 30, -0.27, 27, 37, 17, 77, 0.40]
  ],
  cup: [[133, 45, 19, 0.31, 13, 17, 9, 26, 0.78]],
  bell: [[-139, 39, 16, -0.28, 11, 17, 8, 25, 0.72]],
  "side bloom": [
    [-146, 77, 24, -0.24, 22, 32, 13, 26, 0.83],
    [155, 59, 21, 0.23, 17, 23, 12, 43, 0.44]
  ]
};

const FLOWER_FORMS = [
  {
    name: "crown", axis: -106,
    petals: [
      // Heading, length, width, sweep, arch, curl, fold, depth, palette mix.
      [-156, 257, 51, -0.37, 37, 80, 27, 3, 0.95],
      [-137, 295, 61, 0.28, 71, 108, 36, 1, 0.69],
      [-117, 307, 54, 0.49, 83, 92, 42, 10, 0.21],
      [-91, 266, 48, 0.55, 88, 120, 31, 19, 0.05],
      [-61, 259, 58, 0.40, 64, 79, 36, 26, 0.20],
      [-24, 210, 51, 0.44, 61, 79, 32, 34, 0.41],
      [136, 166, 43, 0.27, 41, 74, 24, 41, 0.92],
      [-140, 160, 36, -0.37, 70, 101, 33, 47, 0.94],
      [-102, 170, 34, 0.64, 115, 107, 36, 55, 0.51],
      [-72, 146, 30, 0.57, 87, 92, 28, 63, 0.10],
      [-33, 135, 34, 0.62, 65, 88, 29, 71, 0.43],
      [-13, 103, 37, 0.46, 47, 48, 23, 73, 0.77]
    ]
  },
  {
    name: "cup", axis: -90,
    petals: [
      [-118, 122, 30, -0.19, 32, 34, 15, 6, 0.62],
      [-79, 134, 33, 0.16, 38, 43, 16, 12, 0.69],
      [-146, 103, 26, -0.24, 29, 34, 14, 17, 0.81],
      [-36, 101, 28, 0.27, 32, 30, 16, 22, 0.72],
      [-100, 69, 23, 0.18, 29, 23, 12, 26, 0.34]
    ]
  },
  {
    name: "bell", axis: -90,
    petals: [
      [-132, 106, 27, -0.27, 25, 36, 13, 8, 0.70],
      [-78, 125, 32, 0.39, 33, 41, 16, 14, 0.85],
      [-44, 87, 24, 0.28, 25, 32, 12, 18, 0.78],
      [-104, 63, 19, -0.17, 28, 24, 11, 25, 0.32]
    ]
  },
  {
    name: "side bloom", axis: -84,
    petals: [
      [-148, 124, 24, -0.54, 26, 37, 17, 4, 0.88],
      [-121, 141, 31, 0.58, 35, 63, 21, 12, 0.77],
      [-100, 142, 25, 0.72, 52, 54, 18, 18, 0.16],
      [-73, 107, 26, 0.74, 39, 42, 22, 28, 0.47],
      [-36, 115, 24, 0.49, 32, 43, 16, 35, 0.72],
      [-123, 77, 16, 0.58, 61, 38, 13, 40, 0.32]
    ]
  }
];

// Compact flowers and closed buds use a single, stronger pigment family.
const RHYTHM_PALETTES = [
  [[182, 63, 85], [232, 104, 105], [255, 171, 150]],
  [[200, 114, 75], [244, 168, 107], [255, 221, 162]],
  [[135, 151, 159], [226, 213, 172], [255, 249, 214]],
  [[110, 81, 165], [179, 129, 204], [235, 185, 232]],
  [[74, 110, 184], [115, 155, 231], [179, 211, 255]],
  [[41, 132, 151], [79, 188, 193], [176, 236, 225]],
  [[77, 132, 113], [131, 189, 144], [202, 233, 175]],
  [[158, 77, 132], [217, 125, 169], [255, 196, 216]]
];

const BLOOM_GRADIENTS = [
  [[48, 73, 148], [144, 211, 248]],
  [[83, 74, 153], [190, 179, 237]],
  [[44, 112, 127], [133, 227, 204]],
  [[47, 119, 159], [175, 238, 222]],
  [[173, 88, 103], [250, 185, 151]],
  [[158, 112, 95], [246, 228, 186]],
  [[155, 73, 94], [246, 143, 137]],
  [[164, 78, 115], [234, 167, 185]],
  [[218, 98, 159], [139, 204, 249], 0.33],
  [[71, 123, 200], [251, 160, 198], 0.34],
  [[182, 78, 153], [168, 223, 253], 0.31],
  [[95, 160, 218], [244, 153, 185], 0.35],
  [[209, 107, 151], [119, 201, 240], 0.36],
  [[70, 132, 208], [246, 181, 217], 0.31],
  [[200, 98, 166], [157, 210, 252], 0.30],
  [[89, 146, 212], [252, 151, 181], 0.33]
].map(([root, tip, across = 0.13]) => ({
  root, tip, across,
  middle: blend(blend(root, tip, 0.48), across > 0.13 ? [197, 176, 226] : coolHighlight, 0.18)
}));

const LEAD_SHAPES = [
  { motif: 0, spread: 1.08, turn: -9, width: 1.02, arch: 1.0, curl: 0.94, flare: 0.17 },
  { motif: 0, spread: 0.83, turn: 5, width: 0.76, arch: 1.22, curl: 1.35, flare: 0.31 },
  { motif: 3, spread: 1.20, turn: -11, width: 1.34, arch: 1.06, curl: 0.90, flare: 0.18 },
  { motif: 0, spread: 1.16, turn: 13, width: 1.14, arch: 0.88, curl: 1.15, flare: 0.23 }
];

const leadShapeIndex = (seed) => (seed >>> 11) & 3;

export function newGardenArtSeed(previous) {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  return previous != null && leadShapeIndex(seed) === leadShapeIndex(previous) ? (seed ^ 2048) >>> 0 : seed;
}

export function createGardenGround(context, width, height) {
  const ground = context.createRadialGradient(width * 0.39, height * 0.41, 0, width * 0.47, height * 0.46, width * 0.70);
  ground.addColorStop(0, "#20342c");
  ground.addColorStop(0.50, "#14251f");
  ground.addColorStop(1, "#0d1715");
  return ground;
}

function planGardenBeds(seed) {
  const random = seededRandom(seed ^ 0xc9b74d51);
  const firstSplit = 350 + random() * 96;
  const secondSplit = 751 + random() * 100;
  const gutter = 40;
  const edges = [
    [52, firstSplit - gutter / 2],
    [firstSplit + gutter / 2, secondSplit - gutter / 2],
    [secondSplit + gutter / 2, GARDEN_WIDTH - 52]
  ];
  const heights = [92, 168, 246];
  const offset = Math.floor(random() * heights.length);
  const beds = edges.map(([left, right], index) => {
    const side = random() < 0.5 ? -1 : 1;
    return {
      left, width: right - left, side,
      top: heights[(index + offset) % heights.length] + (random() - 0.5) * 66,
      root: side < 0 ? 0.70 + random() * 0.16 : 0.14 + random() * 0.16,
      rootY: 755 + random() * 54,
      stagger: 59 + random() * 85
    };
  });
  const order = random() < 0.5 ? [beds[0], beds[2], beds[1]] : [beds[2], beds[0], beds[1]];
  const rotation = Math.floor(random() * INITIAL_STEM_COUNT);
  return order.slice(rotation).concat(order.slice(0, rotation));
}

// Place joints and branch tips across the measured window. Each local form
// scales uniformly, so a narrow window changes the garden's layout.
function layoutGarden(width, height) {
  const scaleX = width / GARDEN_WIDTH;
  const scaleY = height / GARDEN_HEIGHT;
  const size = Math.min(scaleX, scaleY);
  const point = ([x, y]) => [x * scaleX, y * scaleY];
  const curve = (points) => points.map(point);
  const stemAxis = (heading) => {
    const angle = heading * Math.PI / 180;
    return Math.atan2(Math.sin(angle) * scaleY, Math.cos(angle) * scaleX) * 180 / Math.PI;
  };
  const flower = (form) => ({
    ...form,
    origin: point(form.origin),
    axis: stemAxis(form.axis),
    small: form.small || form.petals.every(([, length]) => length <= 84 || length * size < 52),
    petals: form.petals.map(([heading, length, width, sweep, arch, curl, fold, depth, warmth]) => [
      heading, length * size, width * size, sweep, arch * size, curl * size, fold * size, depth * size, warmth
    ])
  });
  return { size, curve, flower };
}

function stemWithFlowerTip(curve, flower) {
  const [from, first, second, tip] = curve;
  const angle = flower.axis * Math.PI / 180;
  const length = Math.min(84, (first[1] - tip[1]) * 0.65, Math.hypot(tip[0] - second[0], tip[1] - second[1]));
  const behind = [tip[0] - Math.cos(angle) * length, tip[1] - Math.sin(angle) * length];
  return [from, first, behind, tip];
}

function pointOnCurve(curve, t) {
  const a = 1 - t;
  return [0, 1].map((index) => a ** 3 * curve[0][index]
    + 3 * a ** 2 * t * curve[1][index] + 3 * a * t ** 2 * curve[2][index] + t ** 3 * curve[3][index]);
}

function createFlowerPockets(reservedBoxes) {
  const columns = GARDEN_WIDTH / CELL_SIZE;
  const rows = GARDEN_HEIGHT / CELL_SIZE;
  const occupied = new Uint8Array(columns * rows);

  function reserve(left, top, right, bottom) {
    for (let row = top; row < bottom; row++) {
      occupied.fill(1, row * columns + left, row * columns + right);
    }
  }

  for (const [x, y, width, height] of reservedBoxes) {
    reserve(Math.max(0, Math.floor((x - 6) / CELL_SIZE)), Math.max(0, Math.floor((y - 6) / CELL_SIZE)),
      Math.min(columns, Math.ceil((x + width + 6) / CELL_SIZE)), Math.min(rows, Math.ceil((y + height + 6) / CELL_SIZE)));
  }

  function fits(left, top, width, height) {
    for (let row = top; row < top + height; row++) {
      for (let column = left; column < left + width; column++) {
        if (occupied[row * columns + column]) return false;
      }
    }
    return true;
  }

  return function takePocket(anchors, random, { maxWidth, tallShootHeight } = {}) {
    const companion = maxWidth !== undefined;
    let best;
    for (const [width, height] of POCKET_SIZES.slice(companion ? 2 : 0)) {
      const flowerWidth = width * CELL_SIZE - 10;
      if (companion && flowerWidth > maxWidth) continue;
      for (let top = 1; top + height < rows; top++) {
        for (let left = 1; left + width < columns; left++) {
          if (!fits(left, top, width, height)) continue;
          const x = (left + width / 2) * CELL_SIZE;
          const y = (top + height / 2) * CELL_SIZE;
          const bottom = (top + height) * CELL_SIZE;
          let root = [x, GARDEN_HEIGHT - 14];
          let distance = Infinity;
          if (!companion) {
            distance = tallShootHeight === undefined
              ? 180 + Math.abs(y - 570) * 0.70
              : Math.abs(y - tallShootHeight) * 1.25 + 48;
          }
          for (const { point: [ax, ay], crownTop, crownWidth } of anchors) {
            const rise = ay - bottom;
            if (rise < 18 || top * CELL_SIZE < crownTop + 12 || flowerWidth > crownWidth ||
                Math.abs(x - ax) > rise * 1.6 + 36) continue;
            const branchDistance = Math.hypot(x - ax, y - ay);
            if (branchDistance >= distance) continue;
            distance = branchDistance;
            root = [ax, ay];
          }
          if (!Number.isFinite(distance)) continue;
          const sizePenalty = (4 - width) * CELL_SIZE * (tallShootHeight === undefined ? 1 : 2.2);
          const edgeDistance = Math.min(x, GARDEN_WIDTH - x, y, GARDEN_HEIGHT - y);
          const edgePenalty = Math.max(0, 118 - edgeDistance);
          const score = distance + sizePenalty + edgePenalty + random() * (companion ? 18 : 44);
          if (!best || score < best.score) best = { left, top, width, height, root, score };
        }
      }
    }
    if (!best) return;
    const { left, top, width, height, root } = best;
    reserve(left, top, left + width, top + height);
    const inset = 5;
    const box = [left * CELL_SIZE + inset, top * CELL_SIZE + inset, width * CELL_SIZE - 2 * inset, height * CELL_SIZE - 2 * inset];
    return { box, root };
  };
}

function branchTo([x, y], flower, bend) {
  const [tipX, tipY] = flower.origin;
  return stemWithFlowerTip([
    [x, y], [mix(x, tipX, 0.30) + bend, mix(y, tipY, 0.42)],
    [tipX, mix(y, tipY, 0.79)], [tipX, tipY]
  ], flower);
}

function pointAtHeight(curve, y) {
  let start = 0, end = 1;
  for (let step = 0; step < 16; step++) {
    const middle = (start + end) / 2;
    if (pointOnCurve(curve, middle)[1] > y) start = middle;
    else end = middle;
  }
  return pointOnCurve(curve, (start + end) / 2);
}

function curvePrefix([start, first, second, end], progress) {
  const toward = (a, b) => a.map((value, axis) => mix(value, b[axis], progress));
  const firstStep = toward(start, first);
  const secondStep = toward(first, second);
  const thirdStep = toward(second, end);
  const next = toward(firstStep, secondStep);
  return [start, firstStep, next, toward(next, toward(secondStep, thirdStep))];
}

function drawStem(context, curve, width, progress) {
  if (progress <= 0) return;
  const [start, ...controls] = progress === 1 ? curve : curvePrefix(curve, progress);
  const gradient = context.createLinearGradient(...curve[0], ...curve[3]);
  gradient.addColorStop(0, "#314c42");
  gradient.addColorStop(0.45, "#739a82");
  gradient.addColorStop(1, "#aab69d");
  const left = [], right = [];
  const steps = Math.max(2, Math.ceil(progress * 28));
  for (let step = 0; step <= steps; step++) {
    const t = progress * step / steps;
    const [x, y] = pointOnCurve(curve, t);
    const before = pointOnCurve(curve, Math.max(0, t - 0.003));
    const after = pointOnCurve(curve, Math.min(1, t + 0.003));
    const dx = after[0] - before[0], dy = after[1] - before[1];
    const radius = width * mix(0.5, 0.23, t);
    const scale = radius / (Math.hypot(dx, dy) || 1);
    left.push([x + dy * scale, y - dx * scale]);
    right.push([x - dy * scale, y + dx * scale]);
  }
  context.beginPath();
  context.moveTo(...left[0]);
  for (const point of left.slice(1).concat(right.reverse())) context.lineTo(...point);
  context.closePath();
  context.fillStyle = gradient;
  context.fill();
  context.beginPath();
  context.moveTo(start[0] - width * 0.08, start[1]);
  context.bezierCurveTo(...controls.flatMap(([x, y]) => [x - width * 0.08, y]));
  context.lineWidth = width * 0.13;
  context.lineCap = "round";
  context.strokeStyle = "#9eb39c";
  context.stroke();
}

const PHI = (1 + Math.sqrt(5)) / 2;
const SPIRAL_JOIN = 0.085;

function makePauseSpiral(curve, targetY, left, right, side, radius) {
  return spiralFrom(pointAtHeight(curve, targetY), left, right, side, radius);
}

function spiralFrom([x, y], left, right, side, radius) {
  const centerX = Math.max(left + radius, Math.min(right - radius, x + side * radius * 1.55));
  const centerY = y + radius * 0.18;
  const rimX = centerX - side * radius;
  const join = [[x, y], [mix(x, rimX, 0.50), y - radius * 0.29],
    [rimX, centerY - radius * 0.37], [rimX, centerY]];
  return (t) => {
    if (t < SPIRAL_JOIN) return pointOnCurve(join, t / SPIRAL_JOIN);
    const turn = stageProgress(t, SPIRAL_JOIN, 1) * TAU * 1.85;
    const radiusAtTip = radius * PHI ** (-turn / (Math.PI / 2));
    return [centerX - side * Math.cos(turn) * radiusAtTip, centerY + Math.sin(turn) * radiusAtTip];
  };
}

function measureStem(curve) {
  const steps = 36;
  const distances = [0];
  let previous = curve[0];
  for (let step = 1; step <= steps; step++) {
    const point = pointOnCurve(curve, step / steps);
    distances.push(distances.at(-1) + Math.hypot(point[0] - previous[0], point[1] - previous[1]));
    previous = point;
  }
  return (progress) => {
    if (progress <= 0 || progress >= 1) return progress;
    const distance = distances[steps] * progress;
    const next = distances.findIndex((length) => length > distance);
    if (next < 1) return progress;
    const fraction = (distance - distances[next - 1]) / (distances[next] - distances[next - 1]);
    return (next - 1 + fraction) / steps;
  };
}

export function createRhythmComposition(seed, width, height) {
  seed = seed >>> 0;
  const { size, curve: layoutCurve, flower: layoutFlower } = layoutGarden(width, height);
  const frame = createCanvasLayer(width, height, true);
  const ground = createCanvasLayer(width, height, false);
  ground.fillStyle = createGardenGround(ground, width, height);
  ground.fillRect(0, 0, width, height);
  const groups = [];
  let takePocket, full = false;
  let previous;
  const paletteOrder = [...RHYTHM_PALETTES];
  const pickPalette = seededRandom(seed ^ 0x5946b15d);
  for (let index = paletteOrder.length - 1; index > 0; index--) {
    const other = Math.floor(pickPalette() * (index + 1));
    [paletteOrder[index], paletteOrder[other]] = [paletteOrder[other], paletteOrder[index]];
  }
  const leadShape = LEAD_SHAPES[leadShapeIndex(seed)];
  const beds = planGardenBeds(seed);

  function makeFlower(id, bloom, random, box) {
    const primary = bloom === 0 && (id < INITIAL_STEM_COUNT || box[2] >= 110);
    const lead = primary && id === 0;
    const motifs = primary ? [FLOWER_FORMS[0], FLOWER_FORMS[3]] : [FLOWER_FORMS[3], FLOWER_FORMS[1], FLOWER_FORMS[2]];
    const shape = lead ? leadShape : undefined;
    // Make a separate draw for each mature flower, with no per-garden quota.
    const pickGradient = seededRandom(seed ^ Math.imul(id + 1, 0x43a85b39));
    const gradient = primary ? BLOOM_GRADIENTS[Math.floor(pickGradient() * BLOOM_GRADIENTS.length)] : undefined;
    const motif = shape ? FLOWER_FORMS[shape.motif] : motifs[Math.floor(random() * motifs.length)];
    const scale = (motif.name === "crown" ? 1.20 : 2.03) * (lead ? 2.18 : primary ? 1.12 : bloom === 1 ? 0.75 : 0.55);
    const axis = UPWARD_HEADING + (shape?.turn ?? 0) + (random() - 0.5) * (primary ? 22 : 30);
    const asymmetry = shape ? (seed & 16 ? 1 : -1) : 0;
    const petals = motif.petals.map(([heading, length, width, sweep, arch, curl, fold, depth, warmth]) => {
      const offset = (heading - motif.axis + 540) % 360 - 180;
      const spread = shape?.spread ?? 1;
      return [
        axis + offset * spread + (random() - 0.5) * 12,
        length * scale * (0.94 + random() * 0.12 + (shape?.flare ?? 0) * asymmetry * Math.cos(heading * Math.PI / 180)),
        width * scale * (shape?.width ?? 1), sweep + (random() - 0.5) * 0.21,
        arch * scale * (shape?.arch ?? 1), curl * scale * (shape?.curl ?? 1) * (0.85 + random() * 0.30),
        fold * scale, depth * scale, warmth
      ];
    });
    for (const [heading, length, width, sweep, arch, curl, fold, depth, warmth] of LOWER_PETALS[motif.name]) {
      petals.push([
        axis + heading, length * scale, width * scale * (shape?.width ?? 1), sweep,
        arch * scale, curl * scale, fold * scale, depth * scale, warmth
      ]);
    }
    return fitBloom({
      name: motif.name, origin: [0, 0], axis, petals,
      phase: random() * TAU,
      colorway: paletteOrder[((id * 3 + bloom) % paletteOrder.length + paletteOrder.length) % paletteOrder.length],
      gradient,
      core: primary, stamens: primary && id < INITIAL_STEM_COUNT,
      compactStamens: !primary,
      small: id >= INITIAL_STEM_COUNT && box[2] < 100
    }, box, 0.28 + random() * 0.44, 0.26 + random() * 0.48);
  }

  function makeInitialStem(id, random) {
    const { left, width, top, root, rootY, side, stagger } = beds[id];
    const lead = id === 0;
    const inset = lead ? 0 : 29;
    const lean = lead ? 0 : side * (9 + stagger * 0.09);
    const primary = [
      left + inset + lean, top - (lead ? 16 : 0),
      width - inset * 2, (lead ? 272 : 200) + random() * 28
    ];
    const companionTop = primary[1] + primary[3] + 19;
    const companionWidth = Math.min(128, width * 0.43);
    const boxes = [primary];
    for (let bloom = 1; bloom <= 2; bloom++) {
      const onLeft = (bloom === 1) === (side < 0);
      const drop = bloom === 1 ? 0 : stagger;
      const y = Math.min(rootY - 74, companionTop + drop + random() * 17);
      const scale = bloom === 1 ? 1 : 0.74;
      const w = companionWidth * scale;
      const x = onLeft ? left + 9 : left + width - w - 9;
      const h = Math.min(rootY - 30 - y, (79 + random() * 22) * scale);
      boxes.push([x, y, w, h]);
    }
    const forms = boxes.map((box, bloom) => makeFlower(id, bloom, random, box));
    const from = [left + root * width, rootY];
    const to = forms[0].origin;
    const bend = side * (78 + random() * 72);
    const main = stemWithFlowerTip([
      from, [mix(from[0], to[0], 0.48) + bend, mix(from[1], to[1], 0.31)],
      [to[0] - bend * 0.30, mix(to[1], from[1], 0.24)], to
    ], forms[0]);
    const sideStems = [0.49, 0.57].map((attachment, index) => {
      const flower = forms[index + 1];
      const [tipX, tipY] = flower.origin;
      const start = pointAtHeight(main, mix(tipY, rootY, attachment));
      return branchTo(start, flower, (tipX - start[0]) * 0.12);
    });
    const curves = [main, ...sideStems].map(layoutCurve);
    const laneLeft = left / GARDEN_WIDTH * frame.canvas.width;
    const laneRight = (left + width) / GARDEN_WIDTH * frame.canvas.width;
    const spiralY = mix(from[1], to[1], 0.49) / GARDEN_HEIGHT * frame.canvas.height;
    const spiral = makePauseSpiral(curves[0], spiralY, laneLeft, laneRight, side, 57 * size);
    return {
      boxes, main, crownTop: forms[0].top, crownWidth: primary[2], curves, flowers: forms.map(layoutFlower), spiral,
      widths: [lead ? 3.8 : 3.15, 1.52, 1.25]
    };
  }

  function makeAdditionalStem(id, random) {
    takePocket ??= createFlowerPockets(groups.flatMap(({ boxes }) => boxes));
    const anchors = groups.flatMap(({ main, crownTop, crownWidth }) => [0.12, 0.34, 0.56, 0.76]
      .map((t) => ({ point: pointOnCurve(main, t), crownTop, crownWidth })));
    // Give the first later shoot room to grow above the lower side branches.
    const tallShootHeight = id === INITIAL_STEM_COUNT ? 345 + random() * 115 : undefined;
    const pocket = takePocket(anchors, random, { tallShootHeight });
    if (!pocket) return;
    const { box, root } = pocket;
    const flower = makeFlower(id, 0, random, box);
    const crownTop = flower.top;
    const crownWidth = box[2];
    const bend = (random() - 0.5) * 37;
    const base = root[1] === GARDEN_HEIGHT - 14
      ? [Math.max(27, Math.min(GARDEN_WIDTH - 27, root[0] + bend * 3.1)), root[1]]
      : root;
    const main = branchTo(base, flower, bend);
    const paths = [main];
    const flowers = [flower];
    for (const attachment of [0.26, 0.51]) {
      const start = pointOnCurve(main, attachment);
      const sidePocket = takePocket([{ point: start, crownTop, crownWidth }], random, { maxWidth: crownWidth });
      if (!sidePocket) break;
      const [x, y, w, h] = sidePocket.box;
      const companion = makeFlower(id, flowers.length, random, [x + w * 0.07, y, w * 0.86, h * 0.86]);
      paths.push(branchTo(start, companion, (random() - 0.5) * 27));
      flowers.push(companion);
    }
    const curves = paths.map(layoutCurve);
    const spiral = spiralFrom(pointOnCurve(curves[0], 0.67), 0, width, flower.origin[0] < root[0] ? -1 : 1, 28 * size);
    return {
      main, crownTop, crownWidth, curves, flowers: flowers.map(layoutFlower), spiral,
      widths: [Math.max(1.6, box[2] / 49), 1.25, 1.0]
    };
  }

  function groupAt(id) {
    while (!full && groups.length <= id) {
      const index = groups.length;
      const random = seededRandom(seed ^ Math.imul(index + 1, 0x3c2a24b1));
      const group = (index < INITIAL_STEM_COUNT ? makeInitialStem : makeAdditionalStem)(index, random);
      if (!group) {
        full = true;
        break;
      }
      group.stemProgress = group.curves.map(measureStem);
      groups.push(group);
    }
    return groups[id];
  }

  function sameStage(a, b) {
    return a?.id === b.id && a.blooms.length === b.blooms.length &&
      a.blooms.every(({ stem, open, still }, index) => {
        const other = b.blooms[index];
        return stem === other.stem && open === other.open && still === other.still;
      });
  }

  function render(stages) {
    if (full) stages = stages.slice(0, groups.length);
    if (previous?.length === stages.length && stages.every((stage, index) => sameStage(previous[index], stage))) {
      return frame.canvas;
    }
    frame.clearRect(0, 0, width, height);
    for (const { id, blooms } of stages) {
      const group = groupAt(id);
      if (!group) break;
      for (let index = 0; index < Math.min(blooms.length, group.curves.length); index++) {
        drawStem(frame, group.curves[index], group.widths[index] * size, group.stemProgress[index](blooms[index].stem));
      }
    }
    for (const { id, blooms } of stages) {
      const group = groups[id];
      if (!group) break;
      for (let index = 0; index < Math.min(blooms.length, group.flowers.length); index++) {
        const { open, still } = blooms[index];
        drawOpening(frame, group.flowers[index], open, ground, size, still);
      }
    }
    previous = stages;
    return frame.canvas;
  }

  function drawSpiral(context, { id }, progress) {
    const spiral = groups[id]?.spiral;
    if (!spiral) return;
    const sections = 15;
    for (let section = 0; section < Math.ceil(progress * sections); section++) {
      const start = section / sections;
      const end = Math.min((section + 1) / sections, progress);
      context.beginPath();
      context.moveTo(...spiral(start));
      for (let step = 1; step <= 10; step++) context.lineTo(...spiral(mix(start, end, step / 10)));
      context.lineCap = "round";
      context.lineWidth = mix(id < INITIAL_STEM_COUNT ? 2.65 : 1.55, 0.72, start) * size;
      context.strokeStyle = ink(blend([150, 180, 146], [202, 207, 168], start), mix(0.91, 0.81, start));
      context.stroke();
    }
  }

  return { render, drawSpiral };
}
