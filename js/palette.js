// Colours: terrain, lens ramps, state accents.
export const OCEAN_DEEP = [16, 34, 56];
export const OCEAN_SHALLOW = [36, 84, 120];
export const BG = "#0e1822";

// cover ids from world.tables.cover
export const COVER_RGB = {
  0: [40, 90, 128],   // water
  1: [74, 122, 58],   // forest
  2: [168, 150, 96],  // shrubland
  3: [150, 158, 84],  // savanna / woodland
  4: [176, 170, 100], // grassland
  5: [92, 132, 120],  // wetland
  6: [184, 180, 98],  // cropland
  7: [150, 128, 110], // urban
  8: [236, 240, 244], // snow
  9: [214, 188, 132], // barren / desert
};
export const COVER_ICON = { 1: "forest", 9: "dunes", 8: "snow", 5: "marsh" };

export const RAMPS = {
  gold: ["#5a3f1c", "#8a5a1e", "#b67a22", "#d9a032", "#efcc5a", "#fff3b0"],
  pop: ["#2a2340", "#4a2f6b", "#7a3b84", "#b0487a", "#e06b5f", "#ffb36b"],
  science: ["#4a2f52", "#5b4f8f", "#3f7fb0", "#3fa7b0", "#7fd0a0", "#e0f4a0"],
  forest: ["#3a3424", "#5d5a2c", "#6f7f33", "#4f8f3a", "#2f7a3c", "#1d5c34"],
  power: ["#26203a", "#43306a", "#6c3f8f", "#a352a1", "#d8708f", "#ffb0a0"],
  rain: ["#e8d9a8", "#b9c98a", "#6fae8a", "#3f8fa8", "#2f62a8", "#2a3a8a"],
  mine: ["#3a2e26", "#5c4330", "#86592f", "#b0742c", "#d6993a", "#f4c870"],
  elev: ["#3f6b3a", "#7c9a4e", "#c2b56a", "#b58a52", "#8e6a52", "#cfc6c0", "#ffffff"],
};
export const COVER_LENS = {
  0: "#2c5d86", 1: "#2f7a3c", 2: "#a8925a", 3: "#9aa04c", 4: "#c5b65e", 5: "#4f8f84", 6: "#e3cf6a", 7: "#d9534f", 8: "#f2f4f7", 9: "#e0be84",
};
// muted, distinct accents for states (greedy-coloured so neighbours differ)
export const STATE_PALETTE = ["#c0603a", "#3f7fb5", "#5a9a52", "#b3913a", "#8a5aa8", "#3a9a96", "#c2577e", "#7d8a3a", "#5d6fc0", "#b8743a"];

export function parseHex(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
export const shade = (c, k) => (k >= 0 ? mix(c, [255, 248, 230], k) : mix(c, [0, 0, 0], -k));

export function rampAt(name, breaks, v, log = false) {
  const cols = RAMPS[name];
  if (v == null) return null;
  let k = 0;
  while (k < breaks.length && v >= breaks[k]) k++;
  return parseHex(cols[Math.min(k, cols.length - 1)]);
}
