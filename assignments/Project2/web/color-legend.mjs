import { colorForTrack, COLOR_MAP_CONFIG } from './color-map.mjs';

// Both the browser overlay and immersive panel use the production song colors.
export function drawColorLegend(canvas) {
  canvas.width = 680; canvas.height = 640;
  const c = canvas.getContext('2d');
  c.fillStyle = '#06101aee';
  c.beginPath(); c.roundRect(0, 0, 680, 640, 24); c.fill();
  const label = (text, x, y, size = 28, color = '#a4bdcf') => {
    c.font = `${size}px system-ui, sans-serif`; c.fillStyle = color; c.fillText(text, x, y);
  };
  label('VALENCE × ENERGY', 32, 52, 29, '#eef7ff');
  const left = 112, top = 110, width = 520, height = 300;
  // Small tiles interpolate the exact mapping without approximating it with CSS gradients.
  for (let y = 0; y < 50; y++) for (let x = 0; x < 100; x++) {
    c.fillStyle = colorForTrack({ valence: x / 99, energy: 1 - y / 49 }).hex;
    c.fillRect(left + x * width / 100, top + y * height / 50, width / 100 + .1, height / 50 + .1);
  }
  label('High', left, 96, 25);
  label('Low', left, 442, 25);
  c.save(); c.translate(58, 320); c.rotate(-Math.PI / 2);
  label('Energy →', 0, 0); c.restore();
  label('Negative', left, 480, 25); label('Positive', 526, 480, 25);
  label('Valence →', 280, 522);
  c.fillStyle = COLOR_MAP_CONFIG.missingHex; c.fillRect(32, 556, 24, 24);
  label('Gray: missing audio features', 72, 578, 27);
  label('Song characteristics, not my mood', 32, 618, 24);
  return canvas;
}

if (typeof document !== 'undefined') {
  const legend = document.getElementById('color-legend');
  if (legend) {
    drawColorLegend(legend.querySelector('canvas'));
    // Keep controls clear on small screens; the summary remains keyboard accessible.
    legend.open = !window.matchMedia('(max-width: 760px)').matches;
  }
}
