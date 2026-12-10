import { blend, clamp, createCanvasLayer, ink, mix, renderPetals, smooth, stageProgress } from "./gardenSurface.js";

const TAU = 2 * Math.PI;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const BASE_PETAL_PHASE = 236 * 0.37;
const coral = [223, 119, 116];
const peach = [254, 180, 150];
const ivory = [248, 226, 194];
const sky = [133, 183, 222];
const shade = [37, 55, 68];
export const coolHighlight = [230, 239, 248];

function outline(petal, t, side) {
  const envelope = Math.max(0, Math.sin(Math.PI * t ** (petal.small ? 1.05 : 1.19))) ** 0.52;
  const edge = Math.min(1, Math.abs(side)) ** 6;
  const flutter = Math.sin(t * 18 + side * 2.8 + petal.phase);
  const rim = envelope * edge * t;
  const ruffle = petal.finish * Math.min(1, petal.width / 40) * rim * Math.sin(t * 39 + side * 3 + petal.phase);
  const heading = petal.heading + petal.sweep * t ** 1.26;
  const curlBack = petal.inward ?? 0;
  const radius = petal.length * (t - curlBack * 0.27 * t ** 4)
    - petal.finish * petal.curl * 0.35 * t ** 3.8;
  const lateral = envelope * (side * petal.width * (0.65 + 0.43 * t + 0.058 * flutter * petal.finish)
    + petal.width * (petal.small ? 0.045 : 0.15) * Math.sin(t * 5 + petal.phase)) + ruffle * 3.2 * side;
  const z = petal.depth + petal.arch * envelope
    + petal.finish * (petal.curl * (0.88 * t ** 3.8 + 0.20 * side ** 2 * envelope)
    + petal.fold * envelope * (0.52 * Math.sin(side * 4.4 + t * 5 + petal.phase) + 0.11 * flutter * edge))
    + ruffle * 4.5 + curlBack * petal.length * 0.38 * t ** 3;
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

function petalVertex(petal, project, t, side, gradientAmount = 0) {
  const { light, grazing } = surfaceLight(petal, Math.max(0.002, Math.min(0.998, t)), side);
  const warm = clamp(petal.warmth * 0.82 + 0.20 * Math.sin(t * 5 + side * 2 + petal.phase));
  const [cool, warmRoot, warmTip] = petal.colorway ?? [sky, coral, peach];
  let pigment = blend(cool, blend(warmRoot, warmTip, 0.2 + 0.67 * light), warm);
  let edgeColor = blend(cool, ivory, warm);
  let highlightColor = ivory;
  if (gradientAmount > 0) {
    const { root, middle, tip, across } = petal.gradient;
    const variation = Math.sin(Math.PI * t) * across * Math.sin(side * 1.9 + petal.phase);
    const distance = smooth(clamp((t - 0.06) / 0.88 + variation));
    const graded = distance < 0.5 ? blend(root, middle, distance * 2) : blend(middle, tip, distance * 2 - 1);
    pigment = blend(pigment, graded, gradientAmount);
    highlightColor = blend(ivory, coolHighlight, gradientAmount);
    edgeColor = blend(edgeColor, blend(graded, highlightColor, 0.26), gradientAmount);
  }
  const color = blend(shade, pigment, clamp((0.29 + t * 1.72) * (0.59 + 0.43 * light)));
  const highlight = 0.26 * light ** 3 * Math.sin(Math.PI * t) + 0.23 * grazing;
  let tint = blend(color, highlightColor, highlight * petal.finish);
  const rim = Math.abs(side) ** 13 * (0.055 + grazing * 0.22);
  tint = blend(tint, edgeColor, rim * petal.finish);
  return [...project(...outline(petal, t, side)), ...tint];
}

function makePetals(form) {
  return form.petals.map((tuple, index) => {
    const [heading, length, width, sweep, arch, curl, fold, depth, warmth] = tuple;
    return {
      origin: form.origin,
      heading: heading * Math.PI / 180,
      length, width: width * (form.small ? 1.19 : 1), sweep: sweep * (form.small ? 0.73 : 1),
      arch, curl, fold, depth, warmth,
      small: form.small,
      phase: (index * GOLDEN_ANGLE + BASE_PETAL_PHASE + form.phase) % TAU,
      colorway: form.colorway,
      gradient: form.gradient,
      finish: form.small ? 0.22 : 1,
      narrow: form.name !== "crown"
    };
  });
}

export function fitBloom(form, [x, y, width, height], across, down) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const petal of makePetals(form)) {
    for (let step = 0; step <= 28; step++) {
      for (const side of [-1, 0, 1]) {
        const [px, py] = outline(petal, step / 28, side);
        left = Math.min(left, px);
        right = Math.max(right, px);
        top = Math.min(top, py);
        bottom = Math.max(bottom, py);
      }
    }
  }
  const scale = Math.min(1, width / (right - left), height / (bottom - top));
  const spareWidth = width - (right - left) * scale;
  const spareHeight = height - (bottom - top) * scale;
  return {
    ...form,
    origin: [
      x + spareWidth * across - left * scale,
      y + spareHeight * down - top * scale
    ],
    top: y + spareHeight * down,
    petals: form.petals.map(([heading, length, width, sweep, arch, curl, fold, depth, warmth]) => [
      heading, length * scale, width * scale, sweep, arch * scale, curl * scale, fold * scale, depth * scale, warmth
    ])
  };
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

function drawFibers(context, petals, project, visible, size, finished) {
  for (const petal of petals) {
    if (petal.small) {
      // A central vein and two short side veins stay readable at small sizes.
      for (const side of [-0.31, 0, 0.31]) {
        const samples = Array.from({ length: 20 }, (_, step) => {
          const t = mix(0.20, side === 0 ? 0.89 : 0.75, step / 19);
          return outline(petal, t, side * Math.sin(t * Math.PI * 0.75));
        });
        line(context, samples, project, visible, ink(ivory, side === 0 ? 0.31 : 0.18), 0.62 * size);
      }
      continue;
    }
    const count = petal.narrow ? 42 : 82;
    const stride = finished ? 1 : 3;
    const steps = finished ? 22 : 8;
    for (let index = 0; index <= count; index += stride) {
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
        const samples = Array.from({ length: steps }, (_, step) => {
          const t = mix(start, end, (part + step / (steps - 1)) / 4);
          const side = lane * (0.55 + 0.45 * t ** 0.55)
            + (1 - Math.abs(lane)) * (0.14 * Math.sin(t * 8 + petal.phase + lane * 3) + 0.11 * shift)
              * Math.sin(t * Math.PI);
          return outline(petal, t, side);
        });
        const tint = index % 3 === 0 ? shade : ivory;
        line(context, samples, project, visible, ink(tint, opacity * (prominence ? 0.53 : 0.25)),
          (prominence ? 0.74 : 0.43) * size);
      }
    }
    for (const side of [-1, 1]) {
      const edge = Array.from({ length: 124 }, (_, sample) => outline(petal, sample / 123, side));
      line(context, edge, project, visible, ink(petal.warmth > 0.55 ? peach : sky, 0.34), 0.77 * size);
    }
  }
}

function drawStamens(context, form, project, visible, size, emergence, petals) {
  const { origin, name, compactStamens } = form;
  const petalReach = Math.max(...petals.map(({ length }) => length));
  const scale = compactStamens
    ? Math.min(size * 0.55, petalReach / 98) * emergence
    : (name === "side bloom" ? 0.65 : 1) * size * emergence;
  const detailSize = compactStamens ? scale : size * emergence;
  const count = compactStamens ? 7 : name === "side bloom" ? 18 : 22;
  const turn = form.axis * Math.PI / 180 + 0.55;
  const centerDepth = Math.max(...petals.map(({ depth, arch }) => depth + arch * 0.32));
  for (let index = 0; index < count; index++) {
    const angle = turn - 0.48 + index * (compactStamens ? 0.23 : 0.08);
    const reach = (13 + 35 * (0.5 + 0.5 * Math.sin(index * 2.81)) ** 1.7) * scale;
    const filament = Array.from({ length: 24 }, (_, step) => {
      const t = step / 23;
      const curvature = angle - 0.64 * t;
      return [origin[0] + Math.cos(curvature) * reach * t, origin[1] + 6 * detailSize + Math.sin(curvature) * reach * t,
        centerDepth + t * (25 * scale + reach * 0.43)];
    });
    const tint = index % 3 === 0 ? coral : ivory;
    line(context, filament, project, visible, ink(tint, 0.49), 0.67 * detailSize);
    const tip = project(...filament[filament.length - 1]);
    if (!visible(tip)) continue;
    context.fillStyle = ink(index % 3 === 0 ? peach : ivory, 0.75);
    context.beginPath();
    context.ellipse(tip[0], tip[1], 1.8 * detailSize, 0.83 * detailSize, angle, 0, TAU);
    context.fill();
  }
}

function isolatePlant(finished, background, layer) {
  const { width, height } = background.canvas;
  const original = background.getImageData(0, 0, width, height);
  const { data } = original;
  for (let i = 0; i < data.length; i += 4) {
    const difference = Math.max(
      Math.abs(data[i] - finished.data[i]),
      Math.abs(data[i + 1] - finished.data[i + 1]),
      Math.abs(data[i + 2] - finished.data[i + 2])
    );
    const opacity = clamp(difference / 15);
    if (opacity > 0) {
      for (let component = 0; component < 3; component++) {
        const index = i + component;
        // Recover the foreground color at soft edges so it can be laid over
        // the resized background without carrying a halo from the still.
        data[index] += (finished.data[index] - data[index]) / opacity;
      }
    }
    data[i + 3] = opacity * 255;
  }
  layer.putImageData(original, 0, 0);
  return layer.canvas;
}

function prepareFlower(form) {
  const petals = makePetals(form);
  const reach = Math.max(...petals.map((petal) => petal.length));
  return { petals, reach };
}

function unfoldPetals(form, petals, reach, progress) {
  if (progress >= 1) return petals;

  const axis = form.axis * Math.PI / 180;
  const growth = smooth(stageProgress(progress, 0, 0.28));
  const budLength = reach * 0.26;
  return petals.map((petal, index) => {
    // The overlapping bud petals share the stem axis. Individual tips then
    // separate at slightly different times and curl away from that axis.
    const difference = Math.atan2(Math.sin(petal.heading - axis), Math.cos(petal.heading - axis));
    const delay = 0.24 + 0.14 * index / Math.max(1, petals.length - 1);
    const opening = smooth(stageProgress(progress, delay, 0.94 + 0.06 * index / petals.length));
    const stretch = smooth(stageProgress(progress, delay - 0.06, 0.90));
    const budHeading = difference * 0.13 + 0.085 * Math.sin(petal.phase);
    return {
      ...petal,
      heading: axis + mix(budHeading, difference, opening),
      length: mix(budLength * (0.86 + 0.14 * Math.cos(petal.phase)), petal.length, stretch) * growth,
      width: mix(Math.min(petal.width, budLength * 0.27), petal.width, opening) * growth,
      sweep: mix(-budHeading * 0.95, petal.sweep, opening),
      arch: mix(budLength * 0.17, petal.arch, stretch) * growth,
      curl: mix(0, petal.curl, stretch),
      fold: petal.fold * opening,
      depth: petal.depth * growth,
      inward: (1 - opening) * 0.83 + 0.45 * Math.sin(Math.PI * opening)
    };
  });
}

function drawCalyx(context, form, reach, progress) {
  const growth = smooth(stageProgress(progress, 0, 0.24));
  const spread = smooth(stageProgress(progress, 0.27, 0.60));
  const tucked = smooth(stageProgress(progress, 0.50, 0.93));
  const length = reach * 0.21 * growth * (1 - tucked);
  if (length < 0.3) return;

  context.save();
  context.translate(...form.origin);
  context.rotate(form.axis * Math.PI / 180);
  for (const side of [-1, 1]) {
    const y = side * length * mix(0.19, 0.74, spread);
    context.beginPath();
    context.moveTo(0, 0);
    context.bezierCurveTo(length * 0.06, side * length * 0.29,
      length * 0.74, y * 1.2, length, y);
    context.quadraticCurveTo(length * 0.70, y * 0.10, 0, 0);
    context.fillStyle = side === 1 ? "#6e9280" : "#456b5d";
    context.fill();
  }
  context.restore();
}

function drawFlowerBase(context, flower, reach, open) {
  const length = reach * 0.075 * smooth(stageProgress(open, 0, 0.30));
  if (length < 0.4) return;
  context.save();
  context.translate(...flower.origin);
  context.rotate(flower.axis * Math.PI / 180);
  context.beginPath();
  context.moveTo(-length, 0);
  context.quadraticCurveTo(-length * 0.25, -length * 0.13, length * 0.21, -length * 0.42);
  context.quadraticCurveTo(length * 0.38, 0, length * 0.21, length * 0.42);
  context.quadraticCurveTo(-length * 0.25, length * 0.13, -length, 0);
  context.fillStyle = "#769083";
  context.fill();
  context.restore();
}

function flowerRegion(origin, reach, ground) {
  const [x, y] = origin;
  const left = Math.max(0, Math.floor(x - reach));
  const top = Math.max(0, Math.floor(y - reach));
  const width = Math.min(ground.canvas.width, Math.ceil(x + reach)) - left;
  const height = Math.min(ground.canvas.height, Math.ceil(y + reach)) - top;
  return { left, top, width, height };
}

function paintPetals(petals, form, ground, region, size, open) {
  const { left, top, width, height } = region;
  const backing = createCanvasLayer(width, height, false);
  const picture = createCanvasLayer(width, height, false);
  backing.drawImage(ground.canvas, -left, -top);
  picture.drawImage(backing.canvas, 0, 0);
  const project = (px, py, z) => [px - left, py - top, z / (120 * size)];
  const finished = open === 1;
  const fine = form?.core;
  const gradientAmount = form?.gradient && smooth(stageProgress(open, 0.48, 0.89));
  const { visible } = renderPetals(picture, petals, project, {
    vertex: gradientAmount
      ? (petal, projection, t, side) => petalVertex(petal, projection, t, side, gradientAmount)
      : petalVertex,
    translucency: 0.16,
    along: finished ? (fine ? 80 : 54) : 28, across: finished ? (fine ? 50 : 36) : 16
  });
  drawFibers(picture, petals, project, visible, size, finished);
  const emergence = smooth(stageProgress(open, 0.58, 0.96));
  if ((form.stamens || form.compactStamens) && emergence > 0) {
    drawStamens(picture, form, project, visible, size, emergence, petals);
  }
  return isolatePlant(picture.getImageData(0, 0, width, height), backing, createCanvasLayer(width, height, true));
}

export function drawOpening(context, flower, open, ground, size, still = open === 1) {
  if (open <= 0) return;
  const geometry = flower.geometry ??= prepareFlower(flower);
  drawFlowerBase(context, flower, geometry.reach, open);
  if (flower.sprite?.open !== open) {
    const petals = unfoldPetals(flower, geometry.petals, geometry.reach, open);
    const reach = Math.max(...petals.map(({ length, width, arch, curl, depth }) =>
      Math.hypot(length, width) + (arch + curl + depth) * 0.12)) + 4;
    const region = flowerRegion(flower.origin, reach, ground);
    if (region.width <= 0 || region.height <= 0) return;
    const picture = paintPetals(petals, flower, ground, region, size, open);
    if (still) flower.sprite = { ...region, picture, open };
    context.drawImage(picture, region.left, region.top);
  } else {
    const { picture, left, top } = flower.sprite;
    context.drawImage(picture, left, top);
  }
  drawCalyx(context, flower, geometry.reach, open);
}
