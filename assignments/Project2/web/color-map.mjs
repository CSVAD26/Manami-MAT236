/** Research-informed artistic encoding, not a validated emotion classifier. */
export const COLOR_MAP_VERSION = 'valence-energy-oklch-v4';
export const COLOR_MAP_CONFIG = Object.freeze({
  lightnessMin: 0.30,
  lightnessMax: 0.80,
  chroma: 0.18,
  blueLightnessMin: 0.27,
  blueLightnessMax: 0.72,
  blueChroma: 0.18,
  // Unwrapped hue: blue → violet → magenta → orange-red → gold, avoiding green.
  hueStops: Object.freeze([[0, 255], [0.40, 265], [0.50, 320], [0.60, 385], [1, 435]]),
  missingHex: '#4b5563',
});

function hueAt(value) {
  const stops = COLOR_MAP_CONFIG.hueStops;
  for (let i = 1; i < stops.length; i++) {
    const [x0, h0] = stops[i - 1];
    const [x1, h1] = stops[i];
    if (value <= x1) return (h0 + (h1 - h0) * (value - x0) / (x1 - x0)) % 360;
  }
  return stops.at(-1)[1] % 360;
}

function toLinearRgb(lightness, chroma, hue) {
  const angle = hue * Math.PI / 180;
  const a = chroma * Math.cos(angle), b = chroma * Math.sin(angle);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

const inGamut = rgb => rgb.every(channel => channel >= 0 && channel <= 1);
const encode = value => value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
const valid = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
const hex = rgb => '#' + rgb.map(channel => Math.round(channel * 255).toString(16).padStart(2, '0')).join('');

/** Pass numbers or null; empty CSV strings must never become feature value zero. */
export function colorForTrack({ valence, energy } = {}) {
  if (!valid(valence) || !valid(energy)) {
    return { hex: COLOR_MAP_CONFIG.missingHex, missingFeatures: true,
      lightness: null, chroma: null, hue: null, srgb: null, linearRgb: null,
      gamutAdjusted: false, version: COLOR_MAP_VERSION };
  }
  // Deepen the negative side smoothly; energy still increases L at every valence.
  const blueWeight = (1 - valence) ** 2;
  const minimum = COLOR_MAP_CONFIG.lightnessMin
    + (COLOR_MAP_CONFIG.blueLightnessMin - COLOR_MAP_CONFIG.lightnessMin) * blueWeight;
  const maximum = COLOR_MAP_CONFIG.lightnessMax
    + (COLOR_MAP_CONFIG.blueLightnessMax - COLOR_MAP_CONFIG.lightnessMax) * blueWeight;
  const lightness = minimum + (maximum - minimum) * energy;
  const hue = hueAt(valence);
  let chroma = COLOR_MAP_CONFIG.chroma
    + (COLOR_MAP_CONFIG.blueChroma - COLOR_MAP_CONFIG.chroma) * blueWeight;
  let linearRgb = toLinearRgb(lightness, chroma, hue);
  const gamutAdjusted = !inGamut(linearRgb);
  if (gamutAdjusted) {
    // Preserve the assigned hue and lightness; reduce chroma to fit sRGB.
    let low = 0, high = chroma;
    for (let i = 0; i < 24; i++) {
      const middle = (low + high) / 2;
      if (inGamut(toLinearRgb(lightness, middle, hue))) low = middle;
      else high = middle;
    }
    chroma = low;
    linearRgb = toLinearRgb(lightness, chroma, hue);
  }
  linearRgb = linearRgb.map(channel => Math.max(0, Math.min(1, channel)));
  const srgb = linearRgb.map(encode);
  return { hex: hex(srgb), srgb, linearRgb, lightness, chroma, hue,
    missingFeatures: false, gamutAdjusted, version: COLOR_MAP_VERSION };
}
