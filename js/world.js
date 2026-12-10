// Turns world.json (+ states, cities) into render-ready arrays: per-cell terrain colours, border segments, lens colours.
import { makeGrid, hash01, EDGE_CORNERS } from "./hex.js";
import { COVER_RGB, OCEAN_DEEP, OCEAN_SHALLOW, STATE_PALETTE, mix, shade, parseHex, rampAt, COVER_LENS } from "./palette.js";

export const WATER = -1, FOREIGN = -2;

export function prepareWorld(world, states) {
  const g = makeGrid(world.grid);
  const n = g.size;
  const { owner, elev, relief, cover } = world;

  // distance (in hexes, capped) from water to the nearest land: shallow seas near coasts
  const coastDist = new Uint8Array(n).fill(255);
  let frontier = [];
  for (let i = 0; i < n; i++) if (owner[i] !== WATER) { coastDist[i] = 0; frontier.push(i); }
  for (let d = 1; d <= 6 && frontier.length; d++) {
    const next = [];
    for (const i of frontier) for (let k = 0; k < 6; k++) {
      const j = g.neighbour(i, k);
      if (j >= 0 && coastDist[j] === 255) { coastDist[j] = d; next.push(j); }
    }
    frontier = next;
  }

  // hill-shading from elevation differences, light from the north-west
  const shadeK = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (owner[i] === WATER) continue;
    const z = elev[i];
    const e = (j) => (j < 0 || owner[j] === WATER ? z : elev[j]);
    const west = e(g.neighbour(i, 3)), east = e(g.neighbour(i, 0));
    const north = (e(g.neighbour(i, 4)) + e(g.neighbour(i, 5))) / 2, south = (e(g.neighbour(i, 1)) + e(g.neighbour(i, 2))) / 2;
    const s = ((west - east) + (north - south)) / (g.W * 1000) * 18;
    shadeK[i] = Math.max(-0.35, Math.min(0.35, -s));
  }

  // base terrain colour per cell
  const base = new Array(n);
  for (let i = 0; i < n; i++) {
    const o = owner[i];
    if (o === WATER) {
      const depth = Math.max(0, -elev[i]);
      const t = Math.min(1, (coastDist[i] - 1) / 5 * 0.6 + Math.min(1, depth / 3000) * 0.4);
      let c = mix(OCEAN_SHALLOW, OCEAN_DEEP, t);
      c = shade(c, (hash01(i, 7) - 0.5) * 0.05);
      base[i] = c;
      continue;
    }
    let c = COVER_RGB[cover[i]] || COVER_RGB[6];
    if (cover[i] === 0) c = COVER_RGB[5];
    // high ground fades to rock and snow
    const z = elev[i];
    if (relief[i] >= 2) c = mix(c, [150, 136, 120], Math.min(0.75, (z - 800) / 3000));
    if (z > 4500 || relief[i] === 3) c = mix(c, [228, 230, 236], Math.min(0.85, (z - 4000) / 1500));
    c = shade(c, shadeK[i] + (hash01(i, 3) - 0.5) * 0.08);
    if (o === FOREIGN) c = mix(c, [70, 74, 78], 0.55);
    base[i] = c;
  }

  // state adjacency -> accent colours that differ between neighbours
  const nS = world.states.length;
  const adj = Array.from({ length: nS }, () => new Set());
  for (let i = 0; i < n; i++) {
    if (owner[i] < 0) continue;
    for (let d = 0; d < 3; d++) {
      const j = g.neighbour(i, d);
      if (j >= 0 && owner[j] >= 0 && owner[j] !== owner[i]) { adj[owner[i]].add(owner[j]); adj[owner[j]].add(owner[i]); }
    }
  }
  const stateColor = new Array(nS);
  const order = [...Array(nS).keys()].sort((a, b) => adj[b].size - adj[a].size);
  for (const s of order) {
    const used = new Set([...adj[s]].map((t) => stateColor[t]).filter(Boolean));
    let k = (s * 3) % STATE_PALETTE.length;
    for (let m = 0; m < STATE_PALETTE.length && used.has(STATE_PALETTE[k]); m++) k = (k + 1) % STATE_PALETTE.length;
    stateColor[s] = STATE_PALETTE[k];
  }

  // border segments (world coords): state borders, international borders, coastlines
  const stateSeg = [], intlSeg = [], coastSeg = [];
  for (let i = 0; i < n; i++) {
    for (let d = 0; d < 3; d++) {
      const j = g.neighbour(i, d);
      if (j < 0) continue;
      const a = owner[i], b = owner[j];
      if (a === b) continue;
      const [c0, c1] = EDGE_CORNERS[d];
      const seg = [g.cx[i] + g.corner[c0][0], g.cy[i] + g.corner[c0][1], g.cx[i] + g.corner[c1][0], g.cy[i] + g.corner[c1][1]];
      if (a >= 0 && b >= 0) stateSeg.push(...seg, a, b);
      else if ((a >= 0 && b === FOREIGN) || (b >= 0 && a === FOREIGN)) intlSeg.push(...seg);
      else if (a === WATER || b === WATER) coastSeg.push(...seg);
    }
  }

  // land bounding box of India (for the initial camera)
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const islands = new Set(world.states.filter((s) => s.abbr === "AN" || s.abbr === "LD").map((s) => s.id));
  for (let i = 0; i < n; i++) if (owner[i] >= 0 && !islands.has(owner[i])) {
    x0 = Math.min(x0, g.cx[i]); x1 = Math.max(x1, g.cx[i]); y0 = Math.min(y0, g.cy[i]); y1 = Math.max(y1, g.cy[i]);
  }
  return { g, n, owner, elev, relief, cover, forest: world.forest, base, stateColor, stateSeg, intlSeg, coastSeg,
           indiaBox: [x0, y0, x1, y1], tables: world.tables, rivers: world.rivers, countries: world.countries || [] };
}

// Colour every cell for the active lens (null = terrain). Returns an array of rgb triplets.
export function lensColors(w, lens, states) {
  if (!lens) return w.base;
  const out = new Array(w.n);
  const stateCol = lens.per === "hex" ? null : states.map((s) => rampAt(lens.palette, lens.breaks, s.stats[lens.field]));
  for (let i = 0; i < w.n; i++) {
    const o = w.owner[i];
    const b = w.base[i];
    if (o < 0) { out[i] = o === -2 ? mix(b, [40, 44, 48], 0.35) : b; continue; }
    let c;
    if (lens.id === "cover") c = parseHex(COVER_LENS[w.cover[i]] || "#888888");
    else if (lens.per === "hex") c = rampAt(lens.palette, lens.breaks, w[lens.field] ? w[lens.field][i] : null);
    else c = stateCol[o];
    if (!c) { out[i] = mix(b, [60, 60, 60], 0.7); continue; }
    const lum = (b[0] * 0.3 + b[1] * 0.59 + b[2] * 0.11) / 255;
    out[i] = shade(c, (lum - 0.55) * 0.35);
  }
  return out;
}

export function lensValue(w, lens, states, i) {
  if (!lens || i < 0) return null;
  if (lens.per === "hex") return lens.id === "cover" ? w.tables.cover[w.cover[i]]?.name : w[lens.field]?.[i];
  const o = w.owner[i];
  return o >= 0 ? states[o].stats[lens.field] : null;
}
