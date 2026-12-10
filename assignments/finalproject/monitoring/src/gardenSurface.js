export const clamp = (value) => Math.max(0, Math.min(1, value));
export const mix = (a, b, progress) => a + (b - a) * progress;
export const smooth = (progress) => progress * progress * (3 - 2 * progress);
export const stageProgress = (time, start, end) => clamp((time - start) / (end - start));
export const blend = (a, b, progress) => a.map((channel, index) => mix(channel, b[index], progress));
export const ink = (color, opacity = 1) => `rgba(${color.map(Math.round).join(",")},${opacity})`;

export function createCanvasLayer(width, height, alpha) {
  const layer = document.createElement("canvas");
  layer.width = width;
  layer.height = height;
  return layer.getContext("2d", { alpha, willReadFrequently: !alpha });
}

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
}

// Canvas pixels use a depth buffer so curled petals can cross and occlude one
// another correctly. Interpolated pigment and normals sampled at the vertices
// give the surface its shading without a graphics dependency.
function surfaceBuffer(context, translucency) {
  const { width, height } = context.canvas;
  const image = context.getImageData(0, 0, width, height);
  const depth = new Float32Array(width * height).fill(-Infinity);
  const pixels = new Uint32Array(image.data.buffer);
  const rearDepth = translucency ? new Float32Array(width * height).fill(-Infinity) : null;
  const rearPixels = translucency ? new Uint32Array(width * height) : null;
  const colorBytes = new Uint8ClampedArray([0, 0, 0, 255]);
  const packedColor = new Uint32Array(colorBytes.buffer);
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
  vertex, along, across, translucency
} = {}) {
  const buffer = surfaceBuffer(context, translucency);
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
