import { colorForTrack, COLOR_MAP_CONFIG, COLOR_MAP_VERSION } from '../visualization/color-map.mjs';

const resolution = 129;
const rows = Array.from({ length: resolution }, (_, y) =>
  Array.from({ length: resolution }, (_, x) =>
    colorForTrack({ valence: x / (resolution - 1), energy: y / (resolution - 1) }).srgb));
console.log(JSON.stringify({ version: COLOR_MAP_VERSION, config: COLOR_MAP_CONFIG, rows }));
