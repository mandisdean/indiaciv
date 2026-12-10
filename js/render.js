// Static map layer: hexes, terrain glyphs, rivers, borders, labels, resources. Rendered into an offscreen cache.
import { rgb, mix, shade, parseHex } from "./palette.js";
import { hash01 } from "./hex.js";

const RES_STYLE = {
  "power-coal": ["#2b2b2b", "C"], "power-hydro": ["#2f7fc1", "H"], "power-gas": ["#d9822b", "G"],
  "power-nuclear": ["#d8c021", "N"], "power-solar": ["#f2b01e", "S"], "power-wind": ["#7fc6c9", "W"],
  "power-oil": ["#6b4a2b", "O"], "power-biomass": ["#5d8a3a", "B"],
  coal: ["#1e1e1e", "Co"], iron: ["#9b3b2b", "Fe"], steel: ["#6f7a86", "St"], bauxite: ["#c46d3b", "Bx"],
  aluminium: ["#a9b4bf", "Al"], manganese: ["#7b4f8f", "Mn"], chromite: ["#3f7a62", "Cr"], copper: ["#c97b3a", "Cu"],
  zinclead: ["#5e6d7a", "Zn"], cement: ["#9a948a", "Ce"], oil: ["#3b3027", "Rf"], phosphate: ["#8a9a3a", "P"],
  titanium: ["#4d6a8a", "Ti"], gold: ["#d4af37", "Au"], diamond: ["#a8d8f0", "◆"], other: ["#777", "•"],
};
export const resStyle = (item) => RES_STYLE[item.kind === "power" ? "power-" + item.type : item.type] || RES_STYLE.other;

function hexPath(ctx, w, i, sx, sy, s, shrink = 1) {
  const c = w.g.corner;
  ctx.moveTo(sx + c[0][0] * s * shrink, sy + c[0][1] * s * shrink);
  for (let k = 1; k < 6; k++) ctx.lineTo(sx + c[k][0] * s * shrink, sy + c[k][1] * s * shrink);
  ctx.closePath();
}

function drawGlyph(ctx, w, i, x, y, r, lensOn) {
  const rel = w.relief[i], cov = w.cover[i];
  const a = lensOn ? 0.35 : 0.85;
  if (rel >= 2) { // mountain peaks
    const k = rel === 3 ? 1.1 : 0.9;
    const off = (hash01(i, 11) - 0.5) * r * 0.3;
    ctx.fillStyle = `rgba(70,58,48,${a})`;
    ctx.beginPath(); ctx.moveTo(x - r * 0.55 * k + off, y + r * 0.35); ctx.lineTo(x + off, y - r * 0.5 * k); ctx.lineTo(x + r * 0.55 * k + off, y + r * 0.35); ctx.fill();
    ctx.fillStyle = `rgba(250,250,252,${a})`;
    ctx.beginPath(); ctx.moveTo(x - r * 0.18 * k + off, y - r * 0.2 * k); ctx.lineTo(x + off, y - r * 0.5 * k); ctx.lineTo(x + r * 0.18 * k + off, y - r * 0.2 * k); ctx.fill();
  } else if (rel === 1) { // hills
    ctx.strokeStyle = `rgba(80,64,44,${a * 0.8})`; ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.beginPath(); ctx.arc(x - r * 0.22, y + r * 0.22, r * 0.3, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + r * 0.25, y + r * 0.1, r * 0.25, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  }
  if (cov === 1 && rel < 2) { // trees
    ctx.fillStyle = `rgba(30,70,34,${a})`;
    for (let t = 0; t < 3; t++) {
      const tx = x + (t - 1) * r * 0.32 + (hash01(i, t) - 0.5) * r * 0.15, ty = y + (t === 1 ? -r * 0.18 : r * 0.12);
      ctx.beginPath(); ctx.moveTo(tx, ty - r * 0.28); ctx.lineTo(tx + r * 0.14, ty + r * 0.1); ctx.lineTo(tx - r * 0.14, ty + r * 0.1); ctx.fill();
    }
  } else if (cov === 9 && rel < 2) { // dunes
    ctx.strokeStyle = `rgba(150,110,60,${a * 0.8})`; ctx.lineWidth = Math.max(1, r * 0.07);
    for (let t = 0; t < 2; t++) {
      const yy = y - r * 0.1 + t * r * 0.3;
      ctx.beginPath(); ctx.moveTo(x - r * 0.45, yy); ctx.quadraticCurveTo(x - r * 0.15, yy - r * 0.2, x + r * 0.05, yy); ctx.quadraticCurveTo(x + r * 0.25, yy - r * 0.18, x + r * 0.45, yy); ctx.stroke();
    }
  } else if (cov === 5) { // marsh
    ctx.strokeStyle = `rgba(40,80,90,${a})`; ctx.lineWidth = Math.max(1, r * 0.06);
    for (let t = -1; t <= 1; t++) { ctx.beginPath(); ctx.moveTo(x + t * r * 0.25, y + r * 0.25); ctx.lineTo(x + t * r * 0.25, y - r * 0.15); ctx.stroke(); }
  } else if (cov === 7 && rel < 2) { // built-up
    ctx.fillStyle = `rgba(60,48,40,${a})`;
    for (let t = 0; t < 3; t++) ctx.fillRect(x - r * 0.4 + t * r * 0.3, y - r * (0.1 + 0.12 * ((t + i) % 3)), r * 0.2, r * (0.35 + 0.12 * ((t + i) % 3)));
  }
}

function spaced(s) { return s.toUpperCase().split("").join("\u200A"); }

/**
 * Render the static layer for a view.
 * opts: { colors, lens, showResources, resources, selectedState, states }
 */
export function renderStatic(ctx, w, cam, box, opts) {
  const { g } = w;
  const s = cam.scale;
  const [vx0, vy0, vx1, vy1] = box; // world rect covered by this canvas
  const W = ctx.canvas.width, H = ctx.canvas.height, k = W / ((vx1 - vx0) * s); // device px per css px
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = "#10223a"; ctx.fillRect(0, 0, W, H);
  const X = (x) => (x - vx0) * s, Y = (y) => (y - vy0) * s;
  const r0 = Math.max(0, Math.floor(vy0 / g.H) - 1), r1 = Math.min(g.rows - 1, Math.ceil(vy1 / g.H) + 1);
  const c0 = Math.max(0, Math.floor(vx0 / g.W) - 1), c1 = Math.min(g.cols - 1, Math.ceil(vx1 / g.W) + 1);
  const hexPx = g.R * s;
  const cols = opts.colors;

  // 1. hex fills
  const small = hexPx < 2.2;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const i = r * g.cols + c;
      const col = cols[i];
      ctx.fillStyle = rgb(col);
      const x = X(g.cx[i]), y = Y(g.cy[i]);
      if (small) { ctx.fillRect(x - g.W * s / 2 - 0.5, y - g.H * s / 2 - 0.5, g.W * s + 1, g.H * s + 1); continue; }
      ctx.beginPath(); hexPath(ctx, w, i, x, y, s, 1.02); ctx.fill();
    }
  }
  // 2. hex outlines and selection tint
  if (hexPx >= 7) {
    ctx.strokeStyle = `rgba(20,16,10,${Math.min(0.28, (hexPx - 7) / 30 + 0.1)})`; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * g.cols + c; if (w.owner[i] === -1) continue;
      hexPath(ctx, w, i, X(g.cx[i]), Y(g.cy[i]), s, 0.985);
    }
    ctx.stroke();
  }
  if (opts.selectedState != null) {
    ctx.fillStyle = "rgba(255,240,190,0.16)"; ctx.beginPath();
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * g.cols + c; if (w.owner[i] !== opts.selectedState) continue;
      hexPath(ctx, w, i, X(g.cx[i]), Y(g.cy[i]), s, 1.02);
    }
    ctx.fill();
  }
  // 3. terrain glyphs
  if (hexPx >= 9) {
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * g.cols + c; if (w.owner[i] === -1) continue;
      drawGlyph(ctx, w, i, X(g.cx[i]), Y(g.cy[i]), hexPx, !!opts.lens);
    }
  }
  // world-edge fade into the background sea
  {
    const fade = 260 * s, bx0 = X(0), by0 = Y(0), bx1 = X(w.worldW), by1 = Y(w.worldH);
    const edge = (x0, y0, x1, y1, rx, ry, rw, rh) => {
      const gr = ctx.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, "rgba(16,34,58,1)"); gr.addColorStop(1, "rgba(16,34,58,0)");
      ctx.fillStyle = gr; ctx.fillRect(rx, ry, rw, rh);
    };
    edge(bx0, 0, bx0 + fade, 0, bx0 - 2, by0 - 2, fade, by1 - by0 + 4);
    edge(bx1, 0, bx1 - fade, 0, bx1 - fade, by0 - 2, fade + 2, by1 - by0 + 4);
    edge(0, by0, 0, by0 + fade, bx0 - 2, by0 - 2, bx1 - bx0 + 4, fade);
    edge(0, by1, 0, by1 - fade, bx0 - 2, by1 - fade, bx1 - bx0 + 4, fade + 2);
  }
  // 4. rivers
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const rv of w.rivers) {
    if (rv.rank > (s < 0.25 ? 6 : s < 0.6 ? 8 : 9)) continue;
    const lw = Math.max(0.8, (10 - rv.rank) * 0.38 * Math.min(2.4, Math.sqrt(s * 3)));
    ctx.strokeStyle = opts.lens ? "rgba(70,140,200,0.55)" : "rgba(64,132,196,0.95)"; ctx.lineWidth = lw;
    ctx.beginPath();
    for (const pts of rv.lines) {
      ctx.moveTo(X(pts[0]), Y(pts[1]));
      for (let p = 2; p < pts.length; p += 2) ctx.lineTo(X(pts[p]), Y(pts[p + 1]));
    }
    ctx.stroke();
  }
  // 5. coastline, state and international borders
  const segs = (arr, stride, style, width, dash) => {
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.setLineDash(dash || []);
    ctx.beginPath();
    for (let p = 0; p < arr.length; p += stride) {
      const x = X(arr[p]), y = Y(arr[p + 1]);
      if (x < -20 || y < -20 || x > W / k + 20 || y > H / k + 20) continue;
      ctx.moveTo(x, y); ctx.lineTo(X(arr[p + 2]), Y(arr[p + 3]));
    }
    ctx.stroke(); ctx.setLineDash([]);
  };
  segs(w.coastSeg, 4, "rgba(210,226,230,0.35)", Math.max(1.5, hexPx * 0.22));
  segs(w.coastSeg, 4, "rgba(30,36,40,0.9)", Math.max(1, hexPx * 0.07));
  segs(w.stateSeg, 6, "rgba(20,14,8,0.6)", Math.max(2, hexPx * 0.16));
  segs(w.stateSeg, 6, hexPx > 6 ? "rgba(246,226,170,0.8)" : "rgba(246,226,170,0.55)", Math.max(0.9, hexPx * 0.06), hexPx > 6 ? [hexPx * 0.5, hexPx * 0.3] : []);
  segs(w.intlSeg, 4, "rgba(20,10,8,0.7)", Math.max(2.4, hexPx * 0.26));
  segs(w.intlSeg, 4, "rgba(232,96,72,0.9)", Math.max(1.2, hexPx * 0.1));
  if (opts.selectedState != null) {
    const sel = [];
    for (let p = 0; p < w.stateSeg.length; p += 6) if (w.stateSeg[p + 4] === opts.selectedState || w.stateSeg[p + 5] === opts.selectedState) sel.push(w.stateSeg[p], w.stateSeg[p + 1], w.stateSeg[p + 2], w.stateSeg[p + 3]);
    segs(sel, 4, "rgba(255,236,160,1)", Math.max(2, hexPx * 0.16));
  }
  // 6. resources
  if (opts.showResources && opts.resources && s >= 0.32) {
    const minMw = s < 0.5 ? 1500 : s < 0.9 ? 600 : s < 1.6 ? 200 : 0;
    const rr = Math.max(5, Math.min(11, hexPx * 0.42));
    ctx.font = `700 ${Math.round(rr * 0.95)}px ui-sans-serif, system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const it of opts.resources.items) {
      if (opts.resFilter && !opts.resFilter(it)) continue;
      if (it.kind === "power" && it.mw < minMw) continue;
      if (it.kind === "mineral" && s < 0.5) continue;
      const x = X(it.x), y = Y(it.y);
      if (x < -20 || y < -20 || x > W / k + 20 || y > H / k + 20) continue;
      const [fill, label] = resStyle(it);
      ctx.fillStyle = "rgba(12,10,8,0.85)";
      ctx.beginPath();
      if (it.kind === "power") ctx.arc(x, y, rr + 1.5, 0, Math.PI * 2);
      else { ctx.moveTo(x, y - rr - 2); ctx.lineTo(x + rr + 2, y); ctx.lineTo(x, y + rr + 2); ctx.lineTo(x - rr - 2, y); ctx.closePath(); }
      ctx.fill();
      ctx.fillStyle = fill; ctx.beginPath();
      if (it.kind === "power") ctx.arc(x, y, rr, 0, Math.PI * 2);
      else { ctx.moveTo(x, y - rr); ctx.lineTo(x + rr, y); ctx.lineTo(x, y + rr); ctx.lineTo(x - rr, y); ctx.closePath(); }
      ctx.fill();
      if (rr >= 7) { ctx.fillStyle = "#fff"; ctx.font = `700 ${Math.round(rr * (label.length > 1 ? 0.8 : 1))}px ui-sans-serif, system-ui, sans-serif`; ctx.fillText(label, x, y + 0.5); }
    }
  }
  // 7. labels: foreign countries, then states
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (s < 1.4) {
    ctx.font = `600 ${Math.round(Math.max(10, Math.min(18, 30 * s)))}px Georgia, 'Times New Roman', serif`;
    ctx.fillStyle = "rgba(200,205,210,0.45)";
    for (const c of w.countries) ctx.fillText(spaced(c.name), X(c.x), Y(c.y));
  }
  if (s > 0.12) {
    for (const st of opts.states) {
      const big = st.area_km2;
      const size = Math.max(9, Math.min(34, Math.sqrt(big) * s * 0.11));
      if (big < 15000 && s < 0.7) continue;
      if (big < 2000 && s < 1.6) continue;
      if (size < 9.5) continue;
      ctx.font = `600 ${Math.round(size)}px Georgia, 'Times New Roman', serif`;
      const x = X(st.label[0]), y = Y(st.label[1]);
      const text = spaced(st.name.replace(" and Nagar Haveli and Daman and Diu", " & NH, D & D").replace(" Islands", ""));
      ctx.lineWidth = Math.max(2, size * 0.18); ctx.strokeStyle = "rgba(40,28,14,0.5)"; ctx.strokeText(text, x, y);
      ctx.fillStyle = opts.selectedState === st.id ? "rgba(255,244,200,0.98)" : "rgba(250,238,205,0.78)";
      ctx.fillText(text, x, y);
    }
  }
}
