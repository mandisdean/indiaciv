// indiaciv — India drawn like a 4X strategy map. Entry point: loads data/*.json, wires camera, rendering and UI.
import { Camera } from "./camera.js";
import { prepareWorld, lensColors, lensValue } from "./world.js";
import { renderStatic } from "./render.js";
import { drawBanners } from "./banners.js";
import * as ui from "./ui.js";
import { compact, int, fmt, esc } from "./format.js";

async function loadJSON(name) {
  const r = await fetch(`data/${name}.json`);
  if (!r.ok) throw new Error(`data/${name}.json: HTTP ${r.status}`);
  return r.json();
}

const CACHE_MARGIN = 200; // css px rendered beyond each viewport edge so short pans are a blit

async function main() {
  const [world, states, cities, resources, lensFile, nation, sources] = await Promise.all(
    ["world", "states", "cities", "resources", "lenses", "nation", "sources"].map(loadJSON));
  const w = prepareWorld(world, states);
  w.worldW = world.width; w.worldH = world.height;
  const lenses = lensFile.lenses;
  const lensById = new Map(lenses.map((l) => [l.id, l]));
  const cityById = new Map(cities.map((c) => [c.id, c]));
  const app = { lens: null, colors: w.base, showResources: true, selectedState: null, selectedCity: null, hits: [] };

  const canvas = document.getElementById("map");
  const ctx = canvas.getContext("2d");
  const cam = new Camera(world.width, world.height);
  let dpr = 1;
  const cache = { cv: document.createElement("canvas"), key: "", box: null, scale: 0 };
  const cctx = cache.cv.getContext("2d");
  let settleTimer = 0, rafQueued = false, interacting = false;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
    canvas.style.width = innerWidth + "px"; canvas.style.height = innerHeight + "px";
    cam.resize(innerWidth, innerHeight);
    cache.key = "";
    requestDraw();
  }

  const staticKey = () => [app.lens?.id, app.showResources, app.selectedState].join("|");

  function renderCache() {
    const box = cam.view(CACHE_MARGIN);
    const wcss = cam.vw + 2 * CACHE_MARGIN, hcss = cam.vh + 2 * CACHE_MARGIN;
    cache.cv.width = Math.round(wcss * dpr); cache.cv.height = Math.round(hcss * dpr);
    renderStatic(cctx, w, cam, box, { colors: app.colors, lens: app.lens, showResources: app.showResources, resources, selectedState: app.selectedState, states });
    cache.box = box; cache.scale = cam.scale; cache.key = staticKey();
  }

  function draw() {
    rafQueued = false;
    const view = cam.view(0);
    const covered = cache.box && view[0] >= cache.box[0] && view[1] >= cache.box[1] && view[2] <= cache.box[2] && view[3] <= cache.box[3];
    const sameScale = Math.abs(cache.scale - cam.scale) < 1e-9;
    if (cache.key !== staticKey() || (!interacting && (!sameScale || !covered)) || (sameScale && !covered)) renderCache();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#10223a"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    // blit cache (possibly scaled while a zoom gesture is in flight)
    const k = cam.scale / cache.scale;
    const [sx, sy] = cam.toScreen(cache.box[0], cache.box[1]);
    const wcss = (cache.box[2] - cache.box[0]) * cam.scale, hcss = (cache.box[3] - cache.box[1]) * cam.scale;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(cache.cv, sx * dpr, sy * dpr, wcss * dpr, hcss * dpr);
    void k;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    app.hits = drawBanners(ctx, cities, cam, { stateColor: w.stateColor, selectedCity: app.selectedCity });
  }
  function requestDraw() { if (!rafQueued) { rafQueued = true; requestAnimationFrame(draw); } }
  function settleSoon() {
    interacting = true;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => { interacting = false; requestDraw(); writeHash(); }, 140);
  }

  // ---------------------------------------------------------------- URL hash: #at=x,y,zoom&lens=id
  function writeHash() {
    const z = Math.log2(cam.scale).toFixed(2);
    let h = `#at=${Math.round(cam.x)},${Math.round(cam.y)},${z}`;
    if (app.lens) h += `&lens=${app.lens.id}`;
    if (app.selectedCity) h += `&city=${app.selectedCity}`;
    else if (app.selectedState != null) h += `&state=${states[app.selectedState].abbr}`;
    if (location.hash !== h) history.replaceState(null, "", h);
  }
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    const at = (p.get("at") || "").split(",").map(Number);
    if (at.length === 3 && at.every(Number.isFinite)) { cam.x = at[0]; cam.y = at[1]; cam.scale = Math.max(cam.minScale, Math.min(cam.maxScale, 2 ** at[2])); cam.clamp(); }
    if (p.get("lens") && lensById.has(p.get("lens"))) setLens(p.get("lens"));
    if (p.get("city") && cityById.has(p.get("city"))) selectCity(p.get("city"), false);
    else if (p.get("state")) { const s = states.find((x) => x.abbr === p.get("state")); if (s) selectState(s.id, false); }
  }

  // ---------------------------------------------------------------- selection
  function setLens(id) {
    app.lens = id ? lensById.get(id) : null;
    app.colors = lensColors(w, app.lens, states);
    ui.setLensButton(id);
    ui.renderLegend(app.lens, sources, w.tables);
    requestDraw(); writeHash();
  }
  const panelCtx = () => ({ sources, nation, states, cities, resources, stateColor: w.stateColor,
    onClose: () => { app.selectedState = null; app.selectedCity = null; ui.closePanel(); requestDraw(); writeHash(); },
    onCity: (id) => selectCity(id, true), onState: (id) => selectState(id, true) });
  function selectState(id, fly) {
    app.selectedState = id; app.selectedCity = null;
    ui.openStatePanel(states[id], panelCtx());
    if (fly) flyTo(states[id].label[0], states[id].label[1], Math.max(cam.scale, 0.35));
    requestDraw(); writeHash();
  }
  function selectCity(id, fly) {
    const c = cityById.get(id); if (!c) return;
    app.selectedCity = id; app.selectedState = c.state;
    ui.openCityPanel(c, panelCtx());
    if (fly) flyTo(c.x, c.y, Math.max(cam.scale, 0.8));
    requestDraw(); writeHash();
  }
  function flyTo(x, y, scale) {
    const x0 = cam.x, y0 = cam.y, s0 = cam.scale, t0 = performance.now(), dur = 450;
    const panelW = document.getElementById("panel").hidden || innerWidth < 700 ? 0 : 200;
    const step = (t) => {
      const u = Math.min(1, (t - t0) / dur), e = u * u * (3 - 2 * u);
      cam.scale = s0 * Math.pow(scale / s0, e);
      cam.x = x0 + (x + panelW / scale - x0) * e; cam.y = y0 + (y - y0) * e;
      interacting = u < 1; requestDraw();
      if (u < 1) requestAnimationFrame(step); else { interacting = false; requestDraw(); writeHash(); }
    };
    requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------- hit testing
  function resourceAt(sx, sy) {
    if (!app.showResources || cam.scale < 0.32) return null;
    const minMw = cam.scale < 0.5 ? 1500 : cam.scale < 0.9 ? 600 : cam.scale < 1.6 ? 200 : 0;
    let best = null, bd = 12 * 12;
    for (const it of resources.items) {
      if (it.kind === "power" && it.mw < minMw) continue;
      if (it.kind === "mineral" && cam.scale < 0.5) continue;
      const [x, y] = cam.toScreen(it.x, it.y);
      const d = (x - sx) ** 2 + (y - sy) ** 2;
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }
  function bannerAt(sx, sy) {
    for (let k = app.hits.length - 1; k >= 0; k--) { const r = app.hits[k].rect; if (sx >= r[0] && sx <= r[2] && sy >= r[1] && sy <= r[3]) return app.hits[k].city; }
    return null;
  }
  function cellAt(sx, sy) { const [x, y] = cam.toWorld(sx, sy); return w.g.cellAt(x, y); }

  function hover(sx, sy) {
    const c = bannerAt(sx, sy);
    if (c) { ui.showTooltip(`<b>${esc(c.name)}</b> · ${esc(states[c.state].name)}<br>${int(c.pop)} people (Census ${c.pop_year})`, sx, sy); canvas.style.cursor = "pointer"; return; }
    const r = resourceAt(sx, sy);
    if (r) { ui.showTooltip(r.kind === "power" ? `<b>${esc(r.name)}</b><br>${esc(r.type)} · ${int(r.mw)} MW${r.src === "cea" ? " (CEA)" : ""}` : `<b>${esc(r.name)}</b><br>${esc(r.commodity)}`, sx, sy); canvas.style.cursor = "pointer"; return; }
    const i = cellAt(sx, sy);
    canvas.style.cursor = "grab";
    if (i < 0 || w.owner[i] === -1) { ui.hideTooltip(); return; }
    const o = w.owner[i];
    const cov = w.tables.cover[w.cover[i]]?.name || "";
    const rel = ["", " · hills", " · mountains", " · high mountains"][w.relief[i]];
    let html = o >= 0 ? `<b>${esc(states[o].name)}</b>` : `<b>Neighbouring country</b>`;
    html += `<br>${esc(cov)}${rel} · ${int(w.elev[i])} m`;
    if (app.lens && o >= 0) {
      const v = lensValue(w, app.lens, states, i);
      html += `<br><span class="tt-lens">${esc(app.lens.name)}: ${app.lens.fmt === "cat" ? esc(v) : esc(fmt(app.lens.fmt, v))}</span>`;
    }
    ui.showTooltip(html, sx, sy);
  }
  function click(sx, sy) {
    const c = bannerAt(sx, sy); if (c) return selectCity(c.id, false);
    const r = resourceAt(sx, sy); if (r) { app.selectedCity = null; ui.openResourcePanel(r, panelCtx()); requestDraw(); return; }
    const i = cellAt(sx, sy);
    if (i >= 0 && w.owner[i] >= 0) return selectState(w.owner[i], false);
    app.selectedState = null; app.selectedCity = null; ui.closePanel(); requestDraw(); writeHash();
  }

  // ---------------------------------------------------------------- input: mouse, wheel, touch
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = drag || { pts: new Map(), moved: 0 };
    drag.pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (drag.pts.size === 2) drag.pinch = pinchState();
    ui.hideTooltip();
  });
  function pinchState() { const [a, b] = [...drag.pts.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 }; }
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) { if (e.pointerType === "mouse") hover(e.clientX, e.clientY); return; }
    const prev = drag.pts.get(e.pointerId); if (!prev) return;
    if (drag.pts.size === 1) {
      const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
      drag.moved += Math.abs(dx) + Math.abs(dy);
      cam.pan(dx, dy); canvas.style.cursor = "grabbing";
      drag.pts.set(e.pointerId, [e.clientX, e.clientY]);
    } else {
      drag.pts.set(e.pointerId, [e.clientX, e.clientY]);
      const p = pinchState();
      cam.pan(p.cx - drag.pinch.cx, p.cy - drag.pinch.cy);
      cam.zoomAt(p.d / drag.pinch.d, p.cx, p.cy);
      drag.pinch = p; drag.moved += 10;
    }
    settleSoon(); requestDraw();
  });
  const end = (e) => {
    if (!drag) return;
    drag.pts.delete(e.pointerId);
    if (drag.pts.size === 0) { if (drag.moved < 6 && e.type === "pointerup") click(e.clientX, e.clientY); drag = null; canvas.style.cursor = "grab"; settleSoon(); }
    else drag.pinch = pinchState();
  };
  canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("pointerleave", () => ui.hideTooltip());
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    cam.zoomAt(Math.exp(-dy * 0.0016), e.clientX, e.clientY);
    settleSoon(); requestDraw();
  }, { passive: false });
  canvas.addEventListener("dblclick", (e) => { cam.zoomAt(2, e.clientX, e.clientY); settleSoon(); requestDraw(); });
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    const step = 80;
    if (e.key === "+" || e.key === "=") cam.zoomAt(1.25, cam.vw / 2, cam.vh / 2);
    else if (e.key === "-") cam.zoomAt(0.8, cam.vw / 2, cam.vh / 2);
    else if (e.key === "ArrowLeft") cam.pan(step, 0);
    else if (e.key === "ArrowRight") cam.pan(-step, 0);
    else if (e.key === "ArrowUp") cam.pan(0, step);
    else if (e.key === "ArrowDown") cam.pan(0, -step);
    else if (e.key === "r" || e.key === "R") { document.getElementById("btn-res").click(); return; }
    else if (e.key === "Escape") { panelCtx().onClose(); return; }
    else if (/^[1-9]$/.test(e.key)) { const l = [null, ...lenses][+e.key - 1]; if (l !== undefined) setLens(l ? l.id : null); return; }
    else return;
    settleSoon(); requestDraw();
  });
  addEventListener("resize", resize);

  // ---------------------------------------------------------------- UI
  ui.renderTopbar(nation, sources);
  ui.initLensDock(lenses, setLens, (on) => { app.showResources = on; requestDraw(); });
  ui.initSources(sources);
  ui.initSearch(cities, states, (id) => selectCity(id, true), (id) => selectState(id, true));
  document.getElementById("btn-share").onclick = async () => {
    writeHash();
    try { await navigator.clipboard.writeText(location.href); ui.toast("Link copied"); } catch { ui.toast(location.href); }
  };

  resize();
  cam.fit(w.indiaBox, 30, 48);
  readHash();
  document.getElementById("loading").remove();
  requestDraw();
  window.indiaciv = { cam, app, w, states, cities, setLens, selectState, selectCity, requestDraw }; // for debugging & screenshots
}

main().catch((err) => {
  console.error(err);
  const el = document.getElementById("loading");
  if (el) el.textContent = "Could not load the map: " + err.message;
});
