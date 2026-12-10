export const background = "#17231F";
export const palette = {
  plum: "#563649",
  rose: "#b78383",
  clay: "#b89179",
  lilac: "#a698b1",
  cream: "#e8d2b6",
  sage: "#78978e",
  pollen: "#c3894d",
  sky: "#81b8f1",
  peach: "#ffb49a",
  indigo: "#344b82"
};

const TAU = 2 * Math.PI;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const clamp = (value) => Math.max(0, Math.min(1, value));
const mix = (a, b, progress) => a + (b - a) * progress;
const rgb = (hex) => [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
const tones = Object.fromEntries(Object.entries(palette).map(([key, value]) => [key, rgb(value)]));

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
}

function basis(seed) {
  const random = seededRandom(seed);
  return { angle: random() * TAU, phase: random() * TAU, lean: random() * TAU };
}

function projection({ width, height }) {
  const scale = width / 5.1;
  return (x, y, z = 0) => [
    width * 0.5 + x * scale,
    height * 0.507 + (-y * 0.966 + z * 0.259) * scale,
    y * 0.259 + z * 0.966
  ];
}

// Radial blades have a swept centerline, independently rolled shoulders and an
// asymmetric pleat. Each smaller whorl rises out of the previous one.
function petalSurface(petal, t, side) {
  const envelope = Math.pow(Math.sin(Math.PI * t), 0.68);
  const sweep = petal.angle + petal.sweep * t ** 1.45;
  const radius = 0.09 + petal.length * t;
  const lip = t ** 2.2;
  const flutter = Math.sin(t * 17 + petal.phase + side * 2.2);
  const width = petal.width * envelope * (0.92 + 0.19 * t + 0.1 * side * flutter * lip);
  const fold = Math.sin(side * 3.3 + t * 1.7 + petal.phase);
  const lateral = side * width;
  const x = Math.cos(sweep) * radius - Math.sin(sweep) * lateral;
  const y = Math.sin(sweep) * radius + Math.cos(sweep) * lateral;
  const z = petal.height
    + petal.arch * Math.sin(Math.PI * t * 0.92)
    - petal.curl * (0.87 * lip - 0.78 * Math.sin(Math.PI * t))
    + envelope * (side * petal.roll * (0.45 + t) + side * side * (0.22 + 0.22 * lip))
    + petal.pleat * envelope * (0.24 * fold + 0.13 * side * side * flutter);
  return [x, y, z];
}

function makeHybridPetals(seed, curl) {
  const { angle, phase, lean } = basis(seed);
  const random = seededRandom(seed ^ 0x14a7c752);
  const petals = [];
  for (let layer = 0; layer < 3; layer++) {
    const count = [7, 5, 4][layer];
    const tier = [1, 0.71, 0.45][layer];
    for (let index = 0; index < count; index++) {
      const heading = angle + (index + layer * 0.44) * TAU / count + (random() - 0.5) * 0.23;
      const bias = Math.cos(heading - lean);
      const shades = [tones.rose, tones.rose, tones.lilac, tones.clay];
      petals.push({
        angle: heading,
        phase: phase + random() * TAU,
        length: tier * (1.97 + 0.21 * bias + random() * 0.22),
        width: tier * (0.41 + random() * 0.12),
        sweep: 0.48 + random() * 0.24 + bias * 0.17,
        height: -0.21 + layer * 0.18 + random() * 0.045,
        arch: 0.18 + layer * 0.09 + random() * 0.08,
        curl: curl * (0.48 + random() * 0.33) * (0.82 + tier * 0.18),
        roll: (random() - 0.48) * 0.6 + bias * 0.10,
        pleat: 0.58 * (0.65 + random() * 0.35),
        tint: shades[Math.floor(random() * shades.length)],
        warmth: 0.22 + random() * 0.38
      });
    }
  }
  return petals;
}

function petalVertex(petal, project, t, side) {
  const point = petalSurface(petal, t, side);
  const before = petalSurface(petal, Math.max(0, t - 0.003), side);
  const after = petalSurface(petal, Math.min(1, t + 0.003), side);
  // Sample just inside closed tips so their normal is well defined.
  const interior = Math.max(0.001, Math.min(0.999, t));
  const left = petalSurface(petal, interior, side - 0.003);
  const right = petalSurface(petal, interior, side + 0.003);
  const [ax, ay, az] = after.map((value, axis) => value - before[axis]);
  const [bx, by, bz] = right.map((value, axis) => value - left[axis]);
  const normal = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
  const length = Math.hypot(...normal) || 1;
  const lighting = Math.abs((-0.46 * normal[0] + 0.55 * normal[1] + 0.70 * normal[2]) / length);
  const pigment = clamp(t * 2.1 + 0.23 + 0.09 * Math.sin(side * 6 + t * 4));
  const edge = clamp(0.15 + t ** 2.2 * petal.warmth + 0.16 * side ** 4);
  const grain = 2.2 * Math.sin(side * 39 + t * 7) * Math.sin(Math.PI * t);
  const color = petal.tint.map((channel, index) => {
    const base = mix(tones.plum[index], channel, pigment);
    return (mix(base, tones.cream[index], edge) + grain) * (0.62 + 0.44 * lighting);
  });
  return [...project(...point), ...color];
}

// Canvas pixels use a depth buffer so curled petals can cross and occlude one
// another correctly. Interpolated pigment and normals sampled at the vertices
// give the surface its shading without a graphics dependency.
function surfaceBuffer(context, translucency, underpainting) {
  const { width, height } = context.canvas;
  const image = underpainting ? context.getImageData(0, 0, width, height) : context.createImageData(width, height);
  const depth = new Float32Array(width * height).fill(-Infinity);
  const pixels = new Uint32Array(image.data.buffer);
  const rearDepth = translucency ? new Float32Array(width * height).fill(-Infinity) : null;
  const rearPixels = translucency ? new Uint32Array(width * height) : null;
  const colorBytes = new Uint8ClampedArray([0, 0, 0, 255]);
  const packedColor = new Uint32Array(colorBytes.buffer);
  const paper = rgb(background);
  const packedPaper = new Uint32Array(new Uint8Array([...paper, 255]).buffer)[0];
  if (!underpainting) pixels.fill(packedPaper);
  rearPixels?.set(pixels);

  function triangle(a, b, c) {
    const abX = b[0] - a[0], abY = b[1] - a[1];
    const acX = c[0] - a[0], acY = c[1] - a[1];
    const area = abX * acY - abY * acX;
    if (Math.abs(area) < 1e-5) return;
    const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const offsetX = x + 0.5 - a[0], offsetY = y + 0.5 - a[1];
        const u = (offsetX * acY - offsetY * acX) / area;
        const v = (abX * offsetY - abY * offsetX) / area;
        const w = 1 - u - v;
        if (u < 0 || v < 0 || w < 0) continue;
        const z = w * a[2] + u * b[2] + v * c[2];
        const pixel = x + y * width;
        const inFront = z > depth[pixel];
        if (!inFront && (!rearDepth || z <= rearDepth[pixel] || depth[pixel] - z < 0.005)) continue;
        for (let channel = 0; channel < 3; channel++) {
          const component = channel + 3;
          colorBytes[channel] = w * a[component] + u * b[component] + v * c[component];
        }
        if (inFront) {
          if (rearDepth && z - depth[pixel] >= 0.005) {
            rearDepth[pixel] = depth[pixel];
            rearPixels[pixel] = pixels[pixel];
          }
          depth[pixel] = z;
          pixels[pixel] = packedColor[0];
        } else {
          rearDepth[pixel] = z;
          rearPixels[pixel] = packedColor[0];
        }
      }
    }
  }

  return {
    triangle,
    visible([x, y, z], tolerance = 0.014) {
      const col = Math.floor(x), row = Math.floor(y);
      return col >= 0 && col < width && row >= 0 && row < height && z >= depth[col + row * width] - tolerance;
    },
    paint() {
      if (rearPixels) {
        const rearBytes = new Uint8ClampedArray(rearPixels.buffer);
        for (let offset = 0; offset < image.data.length; offset += 4) {
          const pixel = offset / 4;
          const gap = depth[pixel] - rearDepth[pixel];
          const transmission = Number.isFinite(gap)
            ? mix(0.44, translucency, clamp(gap / 0.14))
            : translucency;
          for (let channel = 0; channel < 3; channel++) {
            const index = offset + channel;
            image.data[index] = mix(image.data[index], rearBytes[index], transmission);
          }
        }
      }
      context.putImageData(image, 0, 0);
    }
  };
}

export function renderPetals(context, petals, project, {
  vertex = petalVertex, along = 46, across = 34, translucency = 0, underpainting = false
} = {}) {
  const buffer = surfaceBuffer(context, translucency, underpainting);
  for (const petal of petals) {
    let previous;
    for (let row = 0; row <= along; row++) {
      const current = Array.from({ length: across + 1 }, (_, column) => (
        vertex(petal, project, row / along, column / across * 2 - 1)
      ));
      if (previous) {
        for (let column = 0; column < across; column++) {
          buffer.triangle(previous[column], current[column], current[column + 1]);
          buffer.triangle(previous[column], current[column + 1], previous[column + 1]);
        }
      }
      previous = current;
    }
  }
  buffer.paint();
  return buffer;
}

function stroke(context, points, color, width, visible = () => true) {
  context.beginPath();
  let drawing = false;
  for (const point of points) {
    if (!visible(point)) {
      drawing = false;
    } else if (drawing) {
      context.lineTo(point[0], point[1]);
    } else {
      context.moveTo(point[0], point[1]);
      drawing = true;
    }
  }
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke();
}

const ink = (color, alpha) => `rgba(${color.join(",")},${alpha})`;

// A membrane can turn back through its own silhouette. The broad shoulder and
// rim have separate profiles, so changing the curl reshapes the whole blade.
function membrane(petal, t, side) {
  const envelope = Math.sin(Math.PI * t ** 1.3) ** 0.43;
  const tip = t ** 3.3;
  const heading = petal.angle + petal.bend * t ** 1.23 + 0.16 * Math.sin(t * 4 + petal.phase) * t;
  const radius = 0.045 + petal.length * (t - 0.23 * tip * petal.curl);
  const wave = Math.sin(t * 9.5 + side * 1.7 + petal.phase);
  const width = petal.width * envelope * (0.78 + 0.34 * t + 0.13 * side * wave);
  const rim = envelope * Math.min(1, Math.abs(side)) ** 7 * t;
  const ruffle = petal.detail * rim * Math.sin(t * 53 + side * 3 + petal.phase + wave);
  const lateral = side * width + 0.10 * envelope * wave + side * ruffle * 0.038;
  const z = petal.height + 0.27 * envelope + ruffle * 0.046
    + petal.curl * (0.72 * tip + envelope * (0.24 * side ** 2 - 0.12 * side))
    + petal.pleat * envelope * (0.17 * Math.cos(side * 4.9 + t * 4 + petal.phase)
      + 0.14 * side ** 2 * wave);
  return [
    radius * Math.cos(heading) - lateral * Math.sin(heading),
    radius * Math.sin(heading) + lateral * Math.cos(heading),
    z
  ];
}

function membraneNormal(petal, t, side) {
  const sample = Math.max(0.001, Math.min(0.999, t));
  const early = membrane(petal, Math.max(0, sample - 0.004), side);
  const late = membrane(petal, Math.min(1, sample + 0.004), side);
  const left = membrane(petal, sample, side - 0.004);
  const right = membrane(petal, sample, side + 0.004);
  const [ax, ay, az] = late.map((value, index) => value - early[index]);
  const [bx, by, bz] = right.map((value, index) => value - left[index]);
  const normal = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
  const length = Math.hypot(...normal) || 1;
  const orientation = Math.sign(normal[2] * 0.966 + normal[1] * 0.259) || 1;
  return normal.map((component) => component * orientation / length);
}

function membraneLight([x, y, z]) {
  const key = clamp(-0.52 * x + 0.29 * y + 0.803 * z);
  const facing = clamp(0.259 * y + 0.966 * z);
  const rim = (1 - facing) ** 2.4;
  return { key, rim };
}

function membraneVertex(petal, project, t, side) {
  const { key, rim } = membraneLight(membraneNormal(petal, t, side));
  const glow = Math.sin(Math.PI * t) ** 0.55;
  const shoulder = 0.5 + 0.5 * Math.sin(t * 5.7 + side * 2.2 + petal.phase);
  const tint = clamp(0.23 - petal.bias * 0.44 + 0.29 * shoulder + 0.21 * key);
  const edge = Math.abs(side) ** 16;
  const crease = Math.cos((side + 0.13 * Math.sin(t * 7 + petal.phase)) * 21 - 2.6 * t);
  const ridgeShade = 1 + petal.detail * (crease ** 7) * 0.09 * glow;
  const color = tones.sky.map((channel, index) => {
    const pigment = mix(channel, tones.peach[index], tint);
    const shadow = mix(tones.indigo[index], tones.plum[index], tint);
    const base = mix(shadow, pigment, clamp((0.46 + 0.7 * key) * (t * 1.8 + 0.14)));
    const sheen = mix(base, tones.cream[index], glow * (0.33 * key ** 4 + 0.16 * rim));
    const lip = mix(tones.sky[index], tones.peach[index], 0.35 * tint);
    return mix(sheen * ridgeShade, lip, edge * (0.16 + rim * 0.36));
  });
  return [...project(...membrane(petal, t, side)), ...color];
}

function fiberSide(petal, lane, t) {
  const gathered = 0.14 * Math.sin(lane * 7 + petal.phase) * Math.sin(t * Math.PI);
  return (lane + gathered * (1 - Math.abs(lane))) * (0.5 + 0.5 * Math.sin(t * Math.PI / 2))
    + (1 - Math.abs(lane)) * Math.sin(t * 8 - lane * 3 + petal.phase) * 0.1;
}

// Each stroke develops and fades across the fold. A ridge catches a light
// thread on its bright face and a finer shadow where it turns away.
function drawFiber(context, petal, visible, points, settings) {
  const { start, finish, lane, tint, alpha, width } = settings;
  const sections = 5;
  for (let section = 0; section < sections; section++) {
    const progress = (section + 0.5) / sections;
    const t = mix(start, finish, progress);
    const side = fiberSide(petal, lane, t);
    const { key, rim } = membraneLight(membraneNormal(petal, t, side));
    const taper = Math.sin(progress * Math.PI) ** 0.66;
    const contrast = 0.19 + 0.81 * clamp(0.64 * rim + 0.89 * (1 - key));
    const first = Math.round(section / sections * (points.length - 1));
    const last = Math.round((section + 1) / sections * (points.length - 1));
    stroke(context, points.slice(first, last + 1), ink(tint, alpha * taper * contrast),
      width * (0.65 + 0.35 * taper), visible);
  }
}

function drawMembraneFibers(context, petal, project, visible, weight) {
  const { detail, phase } = petal;
  const fiberCount = Math.round(40 + 94 * detail);
  for (let index = 0; index <= fiberCount; index++) {
    const lane = index / fiberCount * 2 - 1;
    const major = index % 9 === 4;
    const start = 0.025 + 0.21 * (0.5 + 0.5 * Math.sin(index * 1.59 + phase)) ** 2;
    const finish = 0.88 + 0.11 * Math.cos(index * 0.79 + phase) ** 2;
    const points = Array.from({ length: 108 }, (_, sample) => {
      const t = mix(start, finish, sample / 107);
      return project(...membrane(petal, t, fiberSide(petal, lane, t)));
    });
    const light = index % 3 !== 0;
    const tint = light ? tones.cream : tones.indigo;
    const alpha = major ? 0.18 + detail * 0.24 : (light ? 0.11 : 0.07) + detail * 0.19;
    drawFiber(context, petal, visible, points, {
      start, finish, lane, tint, alpha, width: weight * (major ? 0.72 : 0.37)
    });
    if (!major || detail === 0) continue;
    // Fine branches peel off a ridge toward its nearest shoulder.
    const depart = 0.26 + 0.31 * Math.sin(index * 2 + phase) ** 2;
    const divergence = Math.sign(lane) * detail * (0.24 + 0.12 * Math.cos(index));
    const branches = Array.from({ length: 56 }, (_, sample) => {
      const progress = sample / 55;
      const t = depart + progress * 0.25;
      const side = fiberSide(petal, lane + divergence * progress ** 1.5, t);
      return project(...membrane(petal, t, Math.max(-1, Math.min(1, side))));
    });
    stroke(context, branches, ink(tones.indigo, detail * 0.16), weight * 0.38, visible);
  }
  for (const side of [-1, 1]) {
    const edge = Array.from({ length: 140 }, (_, sample) => (
      project(...membrane(petal, sample / 139, side))
    ));
    stroke(context, edge, ink(tones.sky, 0.32), weight * 0.68, visible);
  }
}

export function drawPetalStudy(context, seed, { layers, curl, pleat, detail = 0.85 }) {
  const project = projection(context.canvas);
  const random = seededRandom(seed ^ 0x775a19);
  const { angle } = basis(seed);
  const petals = [];
  for (let layer = 0; layer < layers; layer++) {
    const count = [7, 5, 4, 3][layer];
    const scale = [1, 0.66, 0.44, 0.33][layer];
    for (let index = 0; index < count; index++) {
      const heading = (index + layer * 0.29) * TAU / count + 0.17 * angle + (random() - 0.5) * 0.5;
      const bias = Math.cos(heading - 0.6);
      petals.push({
        angle: heading,
        bias,
        length: scale * (2.28 + random() * 0.43 + 0.23 * bias),
        width: scale * (0.55 + random() * 0.24),
        bend: (random() - 0.40) * 0.96 + bias * 0.21,
        height: -0.24 + layer * 0.27 + random() * 0.11,
        phase: random() * TAU,
        curl: curl * (0.53 + random() * 0.72),
        pleat: pleat * (0.67 + random() * 0.47),
        detail
      });
    }
  }
  const buffer = renderPetals(context, petals, project, {
    vertex: membraneVertex, along: 90, across: 64, translucency: 0.18
  });
  const weight = context.canvas.width / 720;
  for (const petal of petals) drawMembraneFibers(context, petal, project, buffer.visible, weight);
  drawMembraneCenter(context, project, buffer.visible, weight, layers, angle);
}

function drawMembraneCenter(context, project, visible, weight, layers, angle) {
  const height = 0.22 + (layers - 1) * 0.27;
  const florets = 76;
  for (let index = 0; index < florets; index++) {
    const heading = angle + index * goldenAngle;
    const radius = 0.13 * Math.sqrt((index + 0.5) / florets);
    const rise = 0.065 * (1 - (radius / 0.13) ** 2) + 0.025 * Math.sin(index * 2.5);
    const tip = project(radius * Math.cos(heading), radius * Math.sin(heading), height + rise);
    if (!visible(tip)) continue;
    const dotRadius = weight * (0.53 + 0.48 * (0.5 + 0.5 * Math.sin(index * 4.1)));
    const tint = index % 5 === 0 ? tones.cream : index % 3 === 0 ? tones.pollen : tones.peach;
    context.fillStyle = ink(tint, 0.71);
    context.beginPath();
    context.arc(tip[0], tip[1], dotRadius, 0, TAU);
    context.fill();
  }
}

// Midpoint integration in polar coordinates. Each new tangent depends on
// position in the field, so nearby launches gather and separate in coherent fans.
export function drawFlowStudy(context, seed, { filaments, twist, current }) {
  const { width, height } = context.canvas;
  const project = projection(context.canvas);
  const { angle, phase, lean } = basis(seed);
  const random = seededRandom(seed ^ 0x51a71f89);
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  const fiberTints = ["plum", "rose", "lilac", "clay", "sage"].map((name) =>
    tones[name].map((channel, index) => Math.round(mix(channel, tones.cream[index], 0.14)))
  );
  const field = (radius, heading) => {
    const relative = heading - angle;
    return twist * (0.47 + 0.92 * Math.exp(-radius * 1.25))
      + current * ((0.61 + 0.13 * Math.cos(relative - lean))
        * Math.sin(5 * relative - 2.7 * radius + phase)
        + 0.29 * Math.sin(9 * relative + 5.3 * radius - lean)
        + 0.19 * Math.cos(2 * relative + 4.3 * radius));
  };

  for (let index = 0; index < filaments; index++) {
    let heading = angle + (index * goldenAngle) % TAU + (random() - 0.5) * 0.085;
    let radius = 0.04 + random() ** 1.8 * 0.47;
    const lobes = Math.cos(5 * (heading - angle) + phase);
    const reach = 1.0 + 0.61 * (0.5 + 0.5 * lobes) + random() ** 0.66 * 0.59
      + 0.22 * Math.cos(heading - lean);
    const step = (reach - radius) / 59;
    const points = [];
    for (let sample = 0; sample < 60; sample++) {
      const z = 0.17 * Math.sin(radius * 2.5 + heading - angle);
      points.push(project(radius * Math.cos(heading), radius * Math.sin(heading), z));
      const midpoint = heading + step * field(radius, heading) * 0.5;
      heading += step * field(radius + step * 0.5, midpoint);
      radius += step;
    }
    const tint = fiberTints[Math.floor(random() * fiberTints.length)];
    const width = 0.38 + random() ** 2 * 0.51;
    stroke(context, points.slice(0, 20), ink(tint, 0.15), width * 0.85);
    stroke(context, points.slice(19, 47), ink(tint, 0.33 + random() * 0.34), width);
    stroke(context, points.slice(46), ink(tint, 0.30), width * 0.66);
  }
}

// An invisible carrier steers each lobe. Its children are brushes with inertia:
// they follow a moving offset and leave individual dots over their lifetimes.
export function drawParticleStudy(context, seed, { spread, drift, offspring }) {
  const { width, height } = context.canvas;
  const project = projection(context.canvas);
  const { angle, phase, lean } = basis(seed);
  const random = seededRandom(seed ^ 0x740dce91);
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  const carriers = [];
  for (let tier = 0; tier < 2; tier++) {
    const count = tier === 0 ? 7 : 4;
    for (let index = 0; index < count; index++) {
      const heading = angle + (index + tier * 0.39) * TAU / count + (random() - 0.5) * 0.36;
      const length = (tier === 0 ? 1.82 : 0.83) + 0.23 * Math.cos(heading - lean) + random() * 0.27;
      carriers.push({
        heading,
        length,
        width: (tier === 0 ? 0.38 : 0.22) + random() * 0.18,
        bend: 0.38 + 0.52 * Math.sin(heading - lean) + random() * 0.19,
        phase: phase + random() * TAU,
        shade: [tones.rose, tones.lilac, tones.clay, tones.sage, tones.pollen][Math.floor(random() * 5)],
        brushSeed: Math.floor(random() * 4294967296),
        depth: 0.13 * Math.sin(heading - lean) + tier * 0.23
      });
    }
  }
  carriers.sort((a, b) => a.depth - b.depth);

  const steps = 91;
  for (const carrier of carriers) {
    const brushRandom = seededRandom(carrier.brushSeed);
    const trace = Array.from({ length: steps }, (_, step) => {
      const age = step / (steps - 1);
      const heading = carrier.heading + carrier.bend * age ** 1.45
        + 0.15 * Math.sin(age * 5 + carrier.phase) * age;
      const radius = 0.035 + carrier.length * age;
      return {
        x: radius * Math.cos(heading),
        y: radius * Math.sin(heading),
        crossX: -Math.sin(heading + carrier.bend * age * 0.65),
        crossY: Math.cos(heading + carrier.bend * age * 0.65),
        envelope: Math.sin(Math.PI * age) ** 0.85 * (0.62 + age * 0.58),
        z: carrier.depth + 0.16 * Math.sin(age * Math.PI)
      };
    });

    const inks = Array.from({ length: 12 }, (_, grade) => {
      const value = grade / 11;
      return carrier.shade.map((channel, index) => Math.round(
        mix(mix(tones.plum[index], channel, clamp(value * 1.8)), tones.cream[index], value ** 3 * 0.74)
      ));
    });
    for (let index = 0; index < offspring; index++) {
      const lateral = brushRandom() * 2 - 1;
      const pigment = brushRandom();
      const brush = 0.22 + brushRandom() ** 1.6 * 0.53;
      const frequency = 4 + brushRandom() * 9;
      const tremor = brushRandom() * TAU;
      const lag = 0.21 + brushRandom() * 0.14;
      const start = Math.floor(brushRandom() ** 1.9 * 24);
      const stop = steps - Math.floor(brushRandom() ** 1.6 * 21);
      let x = trace[start].x, y = trace[start].y, dx = 0, dy = 0;
      for (let step = start; step < stop; step++) {
        const { x: parentX, y: parentY, crossX, crossY, envelope, z } = trace[step];
        const age = step / (steps - 1);
        const life = (step - start + 1) / (stop - start + 1);
        const wing = lateral * spread * carrier.width * envelope
          + drift * envelope * (0.12 * Math.sin(age * frequency + tremor)
            + 0.055 * Math.sin(age * 19 + carrier.phase + lateral * 6));
        const eddy = drift * 0.007 * Math.sin(age * 11 + parentX * 8 - parentY * 4 + carrier.phase);
        dx = dx * 0.49 + (parentX + wing * crossX - x) * lag + eddy;
        dy = dy * 0.49 + (parentY + wing * crossY - y) * lag - eddy * 0.77;
        x += dx;
        y += dy;
        const [screenX, screenY] = project(x, y, z + 0.13 * wing);
        const fade = Math.sin(Math.PI * life) ** 0.54;
        const ridge = 0.5 + 0.5 * Math.cos(lateral * 4.7 + age * 5.9 + carrier.phase);
        const value = clamp(0.13 + age * 0.46 + 0.24 * ridge + 0.19 * pigment);
        const radius = brush * (0.53 + fade * 0.78) * (0.74 + brushRandom() * 0.52);
        context.fillStyle = ink(inks[Math.round(value * 11)], 0.54 * fade * (0.42 + pigment * 0.58));
        context.beginPath();
        context.arc(screenX, screenY, radius, 0, TAU);
        context.fill();
      }
    }
  }
}

export function drawHybridStudy(context, seed, { curl, veins, pollen }) {
  const project = projection(context.canvas);
  const petals = makeHybridPetals(seed, curl);
  const buffer = renderPetals(context, petals, project);
  const veinRandom = seededRandom(seed ^ 0x9cd517ba);

  // Each vein is a streamline in the petal's own (length, width) domain.
  // The depth test hides veins when a different fold crosses in front.
  for (const petal of petals) {
    for (let index = 0; index < veins; index++) {
      const end = 0.77 + veinRandom() * 0.21;
      const side = ((index + 0.5) / veins * 2 - 1) * 0.94;
      const entrance = 0.07 + veinRandom() * 0.14;
      const pointCount = 100;
      const points = Array.from({ length: pointCount }, (_, sample) => {
        const t = mix(entrance, end, sample / (pointCount - 1));
        const lateral = side * (0.24 + 0.74 * Math.sin(t * 1.74))
          + 0.033 * Math.sin(t * 17 + petal.phase + side * 3);
        return project(...petalSurface(petal, t, lateral));
      });
      const tint = index % 3 === 0 ? tones.plum : tones.cream;
      stroke(context, points, ink(tint, 0.40 + veinRandom() * 0.32), 0.41 + veinRandom() * 0.31, buffer.visible);
    }
  }

  const { angle } = basis(seed);
  const pollenRandom = seededRandom(seed ^ 0x336d14c9);
  const filaments = [];
  for (let index = 0; index < pollen; index++) {
    const heading = index * goldenAngle + angle;
    const r = 0.19 + pollenRandom() ** 1.7 * 0.80;
    const height = 0.19 + pollenRandom() * 0.92;
    const bend = 0.11 + pollenRandom() * 0.49;
    const points = Array.from({ length: 46 }, (_, sample) => {
      const t = sample / 45;
      const radius = 0.035 + r * t ** 1.48;
      const direction = heading + bend * t * t;
      return project(radius * Math.cos(direction), radius * Math.sin(direction), 0.04 + height * Math.sin(t * 1.45));
    });
    filaments.push({
      points,
      tip: points[points.length - 1],
      tint: [tones.cream, tones.pollen, tones.plum][Math.floor(pollenRandom() * 3)],
      size: 0.5 + pollenRandom() ** 1.6 * 1.9
    });
  }
  for (const { points, tip, tint, size } of filaments.sort((a, b) => a.tip[2] - b.tip[2])) {
    stroke(context, points, ink(tint, 0.55), 0.62, buffer.visible);
    if (buffer.visible(tip)) {
      context.fillStyle = ink(tint, 0.88);
      context.beginPath();
      context.ellipse(tip[0], tip[1], size, size * 0.7, 0.4, 0, TAU);
      context.fill();
    }
  }
}
