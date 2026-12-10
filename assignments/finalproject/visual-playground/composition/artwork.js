import { renderPetals, seededRandom } from "../blooms.js";

export const STUDY_SEED = 236;
export const SEED_SAMPLES = [STUDY_SEED, 379, 811, 1601, 2719, 6983];

const TAU = 2 * Math.PI;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const clamp = (n) => Math.max(0, Math.min(1, n));
const mix = (a, b, t) => a + (b - a) * t;
const blend = (a, b, t) => a.map((channel, index) => mix(channel, b[index], t));
const ink = (color, opacity = 1) => `rgba(${color.map(Math.round).join(",")},${opacity})`;
const coral = [223, 119, 116];
const peach = [254, 180, 150];
const ivory = [248, 226, 194];
const sky = [133, 183, 222];
const teal = [98, 145, 132];
const shade = [37, 55, 68];

// Attachments and petal gestures were placed by hand in a 1200 × 840 frame.
// Heading angles run clockwise from the right.
const STEM_ROOT = [218, 775];
const BRANCHES = [
  { controls: [[197, 650], [412, 589]], width: 5.7 },
  { controls: [[511, 581], [716, 508]], width: 3.2, parent: [0, 0.55] },
  { controls: [[566, 553], [696, 538]], width: 2.7, parent: [1, 0.19] },
  { controls: [[708, 548], [923, 652]], width: 2.4, parent: [1, 0.46] },
  { controls: [[190, 648], [144, 632]], width: 1.9, parent: [0, 0.27] }
];

const FORMS = [
  {
    name: "crown", axis: -106, origin: [478, 413],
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
      [-33, 135, 34, 0.62, 65, 88, 29, 71, 0.43]
    ]
  },
  {
    name: "bud", axis: -85, origin: [857, 321],
    petals: [
      [-86, 140, 28, 0.42, 39, 47, 17, 17, 0.15],
      [-53, 156, 33, 0.25, 43, 48, 18, 23, 0.54],
      [-121, 103, 23, 0.57, 35, 47, 20, 29, 0.84],
      [-73, 94, 24, 0.53, 44, 56, 16, 36, 0.30]
    ]
  },
  {
    name: "lantern", axis: 88, origin: [713, 652],
    petals: [
      [71, 102, 27, -0.43, 26, 27, 14, 18, 0.70],
      [93, 105, 26, 0.29, 29, 30, 13, 23, 0.86],
      [103, 76, 21, -0.33, 33, 32, 17, 30, 0.41]
    ]
  },
  {
    name: "side bloom", axis: -84, origin: [961, 535],
    petals: [
      [-148, 124, 24, -0.54, 26, 37, 17, 4, 0.88],
      [-121, 141, 31, 0.58, 35, 63, 21, 12, 0.77],
      [-100, 142, 25, 0.72, 52, 54, 18, 18, 0.16],
      [-73, 107, 26, 0.74, 39, 42, 22, 28, 0.47],
      [-36, 115, 24, 0.49, 32, 43, 16, 35, 0.72],
      [-123, 77, 16, 0.58, 61, 38, 13, 40, 0.32]
    ]
  },
  {
    name: "turned bud", axis: -128, origin: [181, 574],
    petals: [
      [-150, 64, 14, -0.51, 18, 28, 9, 7, 0.87],
      [-133, 73, 15, 0.52, 24, 33, 11, 16, 0.82],
      [-93, 55, 12, 0.47, 28, 31, 10, 24, 0.15]
    ]
  }
];

const GARDEN_COLORS = [
  [sky, coral, peach],
  [blend(teal, sky, 0.45), peach, ivory],
  [blend(teal, sky, 0.55), coral, peach],
  [blend(sky, coral, 0.14), coral, peach],
  [teal, coral, peach]
];

const LEAVES = [
  [0, 0.34, -2.42, 101, 12, -0.43],
  [1, 0.69, -1.59, 82, 10, 0.49],
  [2, 0.75, 0.70, 63, 8, -0.64]
];

const SHOOTS = [
  [0, 0.31, -62, -31, -1], [0, 0.55, 89, -34, 1], [0, 0.75, -67, -62, -1],
  [1, 0.39, 62, 35, 1], [1, 0.69, 62, -67, -1], [2, 0.8, -62, 36, 1]
];

function createComposition(seed, garden) {
  const random = seededRandom(seed ^ 0x22ad7d4b);
  const change = (range) => seed === STUDY_SEED ? 0 : (random() * 2 - 1) * range;
  const forms = (garden ? FORMS : FORMS.slice(0, 3)).map((form, index) => {
    const reach = index === 3 ? 28 : index ? 49 : 24;
    const origin = [form.origin[0] + change(reach), form.origin[1] + change(index ? 40 : 28)];
    const tilt = change(index ? 19 : 14);
    const scale = 1 + change(index ? 0.17 : 0.12);
    const openness = change(index ? 0.37 : 0.26);
    const warmShift = change(0.13);
    const phase = change(0.68);
    const petals = form.petals.map(([heading, length, width, sweep, arch, curl, fold, depth, warmth]) => [
      heading + tilt + (((heading - form.axis + 540) % 360) - 180) * openness + change(5),
      length * scale * (1 + change(0.06)), width * scale * (1 + openness * 0.33 + change(0.08)),
      sweep + change(0.17), arch * (1 + change(0.12)), curl * (1 + change(0.20)), fold * (1 + change(0.18)),
      depth, clamp(warmth + warmShift + change(0.08))
    ]);
    return { ...form, origin, petals, phase, colorway: garden ? GARDEN_COLORS[index] : null };
  });
  const curves = [];
  for (const [index, { controls: [first, second], parent }] of BRANCHES.slice(0, forms.length).entries()) {
    const root = parent ? pointOnCurve(curves[parent[0]], parent[1]) : STEM_ROOT;
    curves.push([root, [first[0] + change(23), first[1] + change(22)],
      [second[0] + change(22), second[1] + change(22)], forms[index].origin]);
  }
  return { forms, curves };
}

function outline(petal, t, side) {
  const envelope = Math.max(0, Math.sin(Math.PI * t ** 1.19)) ** 0.52;
  const edge = Math.min(1, Math.abs(side)) ** 6;
  const flutter = Math.sin(t * 18 + side * 2.8 + petal.phase);
  const rim = envelope * edge * t;
  const ruffle = petal.finish * rim * Math.sin(t * 39 + side * 3 + petal.phase);
  const heading = petal.heading + petal.sweep * t ** 1.26;
  const radius = petal.length * (t - petal.finish * petal.curl / petal.length * 0.35 * t ** 3.8);
  const lateral = envelope * (side * petal.width * (0.65 + 0.43 * t + 0.058 * flutter * petal.finish)
    + petal.width * 0.15 * Math.sin(t * 5 + petal.phase)) + ruffle * 3.2 * side;
  const z = petal.depth + petal.arch * envelope
    + petal.finish * (petal.curl * (0.88 * t ** 3.8 + 0.20 * side ** 2 * envelope)
    + petal.fold * envelope * (0.52 * Math.sin(side * 4.4 + t * 5 + petal.phase) + 0.11 * flutter * edge))
    + ruffle * 4.5;
  return [
    petal.origin[0] + Math.cos(heading) * radius - Math.sin(heading) * lateral,
    petal.origin[1] + Math.sin(heading) * radius + Math.cos(heading) * lateral + z * 0.12,
    z
  ];
}

function surfaceLight(petal, t, side) {
  const a = outline(petal, Math.max(0, t - 0.004), side);
  const b = outline(petal, Math.min(1, t + 0.004), side);
  const c = outline(petal, t, side - 0.004);
  const d = outline(petal, t, side + 0.004);
  const [ux, uy, uz] = b.map((value, index) => value - a[index]);
  const [vx, vy, vz] = d.map((value, index) => value - c[index]);
  const z = ux * vy - uy * vx;
  const sign = Math.sign(z) || 1;
  const x = sign * (uy * vz - uz * vy);
  const y = sign * (uz * vx - ux * vz);
  const facing = Math.abs(z) / (Math.hypot(x, y, z) || 1);
  const light = clamp((-0.49 * x - 0.39 * y + 0.78 * Math.abs(z)) / (Math.hypot(x, y, z) || 1));
  return { light, grazing: (1 - facing) ** 2.1 };
}

function petalVertex(petal, project, t, side) {
  const { light, grazing } = surfaceLight(petal, Math.max(0.002, Math.min(0.998, t)), side);
  const warm = clamp(petal.warmth * 0.82 + 0.20 * Math.sin(t * 5 + side * 2 + petal.phase));
  const [cool, warmRoot, warmTip] = petal.colorway ?? [sky, coral, peach];
  const pigment = petal.leaf ? blend(teal, ivory, 0.22 * light) : blend(cool, blend(warmRoot, warmTip, 0.2 + 0.67 * light), warm);
  const color = blend(shade, pigment, clamp((0.29 + t * 1.72) * (0.59 + 0.43 * light)));
  const highlight = 0.26 * light ** 3 * Math.sin(Math.PI * t) + 0.23 * grazing;
  let tint = blend(color, ivory, highlight * petal.finish);
  const rim = Math.abs(side) ** 13 * (0.055 + grazing * 0.22);
  tint = blend(tint, blend(petal.leaf ? teal : cool, ivory, warm), rim * petal.finish);
  const shadow = petal.leaf ? 0.67 : 1;
  return [...project(...outline(petal, t, side)), ...tint.map((channel) => channel * shadow)];
}

function pointOnCurve(curve, t) {
  const a = 1 - t;
  return [0, 1].map((index) => a ** 3 * curve[0][index]
    + 3 * a ** 2 * t * curve[1][index] + 3 * a * t ** 2 * curve[2][index] + t ** 3 * curve[3][index]);
}

function shootCurve(curves, [branch, t, dx, dy, curl]) {
  const [x, y] = pointOnCurve(curves[branch], t);
  return [[x, y], [x + dx * 0.55, y + dy * 0.15 + 25 * curl],
    [x + dx * 1.4, y + dy * 0.8 + 8 * curl], [x + dx, y + dy]];
}

function curvePrefix([start, first, second, end], progress) {
  const toward = (a, b) => a.map((value, axis) => mix(value, b[axis], progress));
  const firstStep = toward(start, first);
  const secondStep = toward(first, second);
  const thirdStep = toward(second, end);
  const next = toward(firstStep, secondStep);
  return [start, firstStep, next, toward(next, toward(secondStep, thirdStep))];
}

function drawStems(context, curves, layoutProof, time = 1) {
  for (const [index, curve] of curves.entries()) {
    const progress = stageProgress(time, ...BRANCH_TIMING[index]);
    if (progress <= 0) continue;
    const [start, ...controls] = progress === 1 ? curve : curvePrefix(curve, progress);
    const { width } = BRANCHES[index];
    const gradient = context.createLinearGradient(...curve[0], ...curve[3]);
    gradient.addColorStop(0, "#314c42");
    gradient.addColorStop(0.45, "#739a82");
    gradient.addColorStop(1, "#aab69d");
    for (const [offset, weight, color] of [[0, 1, gradient], [-0.8, 0.25, "#bec8ac"]]) {
      context.beginPath();
      context.moveTo(start[0] + offset, start[1]);
      context.bezierCurveTo(...controls.flatMap(([x, y]) => [x + offset, y]));
      context.lineWidth = width * weight;
      context.lineCap = "round";
      context.strokeStyle = color;
      context.stroke();
    }
  }
  if (layoutProof) return;

  // Thin secondary shoots follow the stems. Their taper comes from short,
  // individually painted sections rather than a filled strip.
  for (const entry of SHOOTS) {
    const [start, end] = BRANCH_TIMING[entry[0]];
    const attachmentTime = mix(start, end, entry[1]);
    const progress = stageProgress(time, attachmentTime, attachmentTime + 0.15);
    if (progress <= 0) continue;
    const shoot = shootCurve(curves, entry);
    let previous = shoot[0];
    for (let step = 1; step <= Math.ceil(progress * 26); step++) {
      const current = pointOnCurve(shoot, Math.min(progress, step / 26));
      context.beginPath();
      context.moveTo(...previous);
      context.lineTo(...current);
      context.lineWidth = mix(1.65, 0.28, step / 26);
      context.strokeStyle = ink(teal, mix(0.84, 0.21, step / 26));
      context.stroke();
      previous = current;
    }
  }
}

function drawGround(context, width, height) {
  const ground = context.createRadialGradient(width * 0.39, height * 0.41, 0, width * 0.47, height * 0.46, width * 0.70);
  ground.addColorStop(0, "#20342c");
  ground.addColorStop(0.50, "#14251f");
  ground.addColorStop(1, "#0d1715");
  context.fillStyle = ground;
  context.fillRect(0, 0, width, height);
}

function makePetals(form, layoutProof) {
  return form.petals.map((tuple, index) => {
    const [heading, length, width, sweep, arch, curl, fold, depth, warmth] = tuple;
    return {
      origin: form.origin,
      heading: heading * Math.PI / 180,
      length, width, sweep, arch, curl, fold, depth, warmth,
      phase: (index * GOLDEN_ANGLE + STUDY_SEED * 0.37 + form.phase) % TAU,
      colorway: form.colorway,
      finish: layoutProof ? 0 : 1,
      narrow: form.name !== "crown"
    };
  });
}

function line(context, samples, project, visible, color, width) {
  context.beginPath();
  let active = false;
  for (const sample of samples) {
    const point = project(...sample);
    if (!visible(point)) {
      active = false;
      continue;
    }
    if (active) context.lineTo(point[0], point[1]);
    else context.moveTo(point[0], point[1]);
    active = true;
  }
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke();
}

function drawFibers(context, petals, project, visible) {
  for (const petal of petals) {
    const count = petal.leaf ? 12 : petal.narrow ? 42 : 82;
    for (let index = 0; index <= count; index++) {
      const lane = index / count * 2 - 1;
      const prominence = index % 7 === 3;
      const shift = Math.sin(lane * 9 + petal.phase);
      const start = 0.045 + 0.31 * Math.sin(index * 1.49 + petal.phase) ** 4;
      const end = 0.87 + 0.125 * Math.cos(index * 0.83) ** 2;
      for (let part = 0; part < 4; part++) {
        const center = (part + 0.5) / 4;
        const { light, grazing } = surfaceLight(petal, mix(start, end, center), lane);
        const fade = Math.sin(center * Math.PI) ** 0.8;
        const opacity = fade * (0.27 + 0.55 * grazing + 0.28 * (1 - light));
        const samples = Array.from({ length: 22 }, (_, step) => {
          const t = mix(start, end, (part + step / 21) / 4);
          const side = lane * (0.55 + 0.45 * t ** 0.55)
            + (1 - Math.abs(lane)) * (0.14 * Math.sin(t * 8 + petal.phase + lane * 3) + 0.11 * shift)
              * Math.sin(t * Math.PI);
          return outline(petal, t, side);
        });
        const tint = index % 3 === 0 ? shade : petal.leaf ? teal : ivory;
        line(context, samples, project, visible, ink(tint, opacity * (prominence ? 0.53 : 0.25)),
          prominence ? 0.74 : 0.43);
      }
    }
    for (const side of [-1, 1]) {
      const edge = Array.from({ length: 124 }, (_, sample) => outline(petal, sample / 123, side));
      line(context, edge, project, visible, ink(petal.leaf ? teal : petal.warmth > 0.55 ? peach : sky, 0.34), 0.77);
    }
  }
}

function drawStamens(context, form, project, visible) {
  const { origin, name } = form;
  const scale = name === "side bloom" ? 0.65 : 1;
  const count = name === "side bloom" ? 18 : 22;
  for (let index = 0; index < count; index++) {
    const angle = -0.48 + index * 0.08;
    const reach = (13 + 35 * (0.5 + 0.5 * Math.sin(index * 2.81)) ** 1.7) * scale;
    const filament = Array.from({ length: 24 }, (_, step) => {
      const t = step / 23;
      const curvature = angle - 0.64 * t;
      return [origin[0] + Math.cos(curvature) * reach * t, origin[1] + 6 + Math.sin(curvature) * reach * t,
        77 * scale + t * (25 * scale + reach * 0.43)];
    });
    const tint = index % 3 === 0 ? coral : ivory;
    line(context, filament, project, visible, ink(tint, 0.49), 0.67);
    const tip = project(...filament[filament.length - 1]);
    if (!visible(tip)) continue;
    context.fillStyle = ink(index % 3 === 0 ? peach : ivory, 0.75);
    context.beginPath();
    context.ellipse(tip[0], tip[1], 1.8, 0.83, angle, 0, TAU);
    context.fill();
  }
}

export function drawComposition(context, { seed = STUDY_SEED, layoutProof = false, garden = false } = {}) {
  drawStill(context, createComposition(seed, garden), layoutProof);
}

function drawStill(context, design, layoutProof) {
  const { width, height } = context.canvas;
  const project = (x, y, z) => [x * width / 1200, y * height / 840, z / 120];
  const { forms, curves } = design;
  context.save();
  context.setTransform(width / 1200, 0, 0, height / 840, 0, 0);
  drawGround(context, 1200, 840);
  drawStems(context, curves, layoutProof);
  context.restore();
  const petals = forms.flatMap((form) => makePetals(form, layoutProof));
  if (!layoutProof) {
    // Tucked leaves keep the curved skeleton legible at the joins.
    for (const [branch, amount, heading, length, width, sweep] of LEAVES) {
      petals.unshift({
        origin: pointOnCurve(curves[branch], amount), heading, length, width, sweep,
        arch: 12, curl: 15, fold: 7, depth: -4, warmth: 0.26, phase: amount * TAU,
        finish: 1, narrow: true, leaf: true
      });
    }
  }
  const { visible } = renderPetals(context, petals, project, {
    vertex: petalVertex,
    underpainting: true,
    translucency: layoutProof ? 0 : 0.16,
    along: layoutProof ? 45 : 80,
    across: layoutProof ? 27 : 50
  });
  if (!layoutProof) {
    drawFibers(context, petals, project, visible);
    drawStamens(context, forms[0], project, visible);
    if (forms[3]) drawStamens(context, forms[3], project, visible);
  }
}

const BRANCH_TIMING = [[0.02, 0.43], [0.26, 0.68], [0.35, 0.81], [0.46, 0.82], [0.15, 0.44]];
const FORM_TIMING = [[0.40, 0.84], [0.66, 0.94], [0.79, 0.99], [0.78, 0.99], [0.42, 0.69]];
export const REVEAL_MS = 5900;

function offscreenLike(canvas, alpha) {
  const layer = document.createElement("canvas");
  layer.width = canvas.width;
  layer.height = canvas.height;
  return layer.getContext("2d", { alpha, willReadFrequently: !alpha });
}

const stageProgress = (time, start, end) => clamp((time - start) / (end - start));

function maskForm(context, origin, reach, progress) {
  if (progress <= 0) return;
  const eased = progress * progress * (3 - 2 * progress);
  const radius = reach * eased;
  const gradient = context.createRadialGradient(...origin, radius * 0.72, ...origin, radius);
  gradient.addColorStop(0, "#fff");
  gradient.addColorStop(1, "transparent");
  context.fillStyle = gradient;
  context.fillRect(origin[0] - radius, origin[1] - radius, radius * 2, radius * 2);
}

// Call after drawing the seed's still. Branches advance along
// their original curves, then each form opens outward from its attachment.
export function createCompositionReveal(context, seed, garden = false) {
  const design = createComposition(seed, garden);
  const { width, height } = context.canvas;
  const finishedPixels = context.getImageData(0, 0, width, height);
  const ground = offscreenLike(context.canvas, false);
  ground.save();
  ground.scale(width / 1200, height / 840);
  drawGround(ground, 1200, 840);
  ground.restore();
  const stems = offscreenLike(context.canvas, false);
  stems.drawImage(ground.canvas, 0, 0);
  stems.save();
  stems.scale(width / 1200, height / 840);
  drawStems(stems, design.curves, false);
  stems.restore();

  // Separate the completed forms from their underpainting for the reveal.
  // A small threshold absorbs tiny canvas-gradient dithering differences.
  const foreground = offscreenLike(context.canvas, true);
  const layer = stems.getImageData(0, 0, width, height);
  for (let i = 0; i < layer.data.length; i += 4) {
    const difference = Math.max(
      Math.abs(layer.data[i] - finishedPixels.data[i]),
      Math.abs(layer.data[i + 1] - finishedPixels.data[i + 1]),
      Math.abs(layer.data[i + 2] - finishedPixels.data[i + 2])
    );
    layer.data[i] = finishedPixels.data[i];
    layer.data[i + 1] = finishedPixels.data[i + 1];
    layer.data[i + 2] = finishedPixels.data[i + 2];
    layer.data[i + 3] = Math.min(255, Math.max(0, (difference - 2) * 64));
  }
  foreground.putImageData(layer, 0, 0);
  const mask = offscreenLike(context.canvas, true);
  const formReach = design.forms.map((form) => (
    Math.max(...form.petals.map(([, length, width]) => Math.hypot(length, width))) * 1.47 + 31
  ));

  return (time) => {
    if (time >= 1) {
      context.putImageData(finishedPixels, 0, 0);
      return;
    }
    mask.clearRect(0, 0, width, height);
    mask.save();
    mask.scale(width / 1200, height / 840);
    for (const [branch, attachment, , length] of LEAVES) {
      const [start, end] = BRANCH_TIMING[branch];
      const attach = mix(start, end, attachment);
      const origin = pointOnCurve(design.curves[branch], attachment);
      maskForm(mask, origin, length * 1.7, stageProgress(time, attach, attach + 0.19));
    }
    design.forms.forEach(({ origin }, index) => {
      maskForm(mask, origin, formReach[index], stageProgress(time, ...FORM_TIMING[index]));
    });
    mask.restore();
    mask.globalCompositeOperation = "source-in";
    mask.drawImage(foreground.canvas, 0, 0);
    mask.globalCompositeOperation = "source-over";
    context.drawImage(ground.canvas, 0, 0);
    context.save();
    context.scale(width / 1200, height / 840);
    drawStems(context, design.curves, false, time);
    context.restore();
    context.drawImage(mask.canvas, 0, 0);
  };
}
