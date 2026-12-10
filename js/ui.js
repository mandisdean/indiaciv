// DOM UI: top bar, lens dock + legend, info panels (city / state), tooltip, sources modal, search, toast.
import { compact, int, inr, inrBig, pct, fmt, esc } from "./format.js";
import { RAMPS, COVER_LENS } from "./palette.js";

const $ = (id) => document.getElementById(id);

export function srcLink(sources, id, text) {
  const s = sources.find((x) => x.id === id);
  if (!s) return "";
  return `<a class="src" href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.name)} — ${esc(s.year)}">${esc(text || s.publisher.split(" — ")[0])}</a>`;
}

export function renderTopbar(nation, sources) {
  const items = [
    ["👥", (nation.population / 1e9).toFixed(2) + "B ’" + String(nation.population_year).slice(2), `Population, Census ${nation.population_year}`, "census2011", "pop"],
    ["₹", "₹" + (nation.gsdp_sum / 1e12).toFixed(0) + " lakh cr", `Sum of GSDP of the ${nation.gsdp_sum_states} states/UTs that reported ${nation.gsdp_sum_year} (current prices)`, "rbi_t21", "gold"],
    ["🏙", String(nation.million_cities), `Urban agglomerations/cities of 1M+ people, Census ${nation.million_cities_year}`, "census2011_ua", "pop"],
    ["🌧", int(nation.rain_mm) + " mm", `Mean of IMD district normal annual rainfall (${nation.rain_year})`, "imd_rain", "sci"],
    ["📖", pct(nation.literacy), "Literacy rate (age 7+), Census 2011", "census2011", "sci"],
    ["🌳", compact(nation.forest_km2) + " km²", `Forest cover, ISFR ${nation.forest_year}`, "rbi_t99", "forest"],
    ["⚡", int(nation.pc_power_kwh) + " kWh", `Per-capita availability of power, ${nation.pc_power_year}`, "rbi_t138", "power"],
  ];
  $("yields").innerHTML = items.map(([ic, v, t, src, cls]) =>
    `<span class="yield y-${cls}" title="${esc(t)} — source: ${esc((sources.find((s) => s.id === src) || {}).publisher || "")}"><span class="y-ic">${ic}</span>${esc(v)}</span>`).join("");
}

export function initLensDock(lenses, onPick, onToggleRes) {
  const dock = $("lens-dock");
  const quick = [{ id: null, name: "Terrain" }, ...lenses];
  dock.innerHTML = `<button class="lens-btn res-toggle on" id="btn-res" title="Show or hide resources (R)">◆ Resources</button>` +
    quick.map((l) => `<button class="lens-btn${l.id === null ? " on" : ""}" data-lens="${l.id ?? ""}" title="${esc(l.title || "Terrain and land cover")}">${esc(l.name)}</button>`).join("");
  dock.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "btn-res") { b.classList.toggle("on"); onToggleRes(b.classList.contains("on")); return; }
    const id = b.dataset.lens || null;
    dock.querySelectorAll("[data-lens]").forEach((x) => x.classList.toggle("on", (x.dataset.lens || null) === id));
    onPick(id);
  });
}
export function setLensButton(id) {
  $("lens-dock").querySelectorAll("[data-lens]").forEach((x) => x.classList.toggle("on", (x.dataset.lens || null) === id));
}

export function renderLegend(lens, sources, tables) {
  const el = $("legend");
  if (!lens) { el.hidden = true; return; }
  el.hidden = false;
  let body = "";
  if (lens.id === "cover") {
    body = tables.cover.filter((c) => c.id !== 0).map((c) => `<div class="lg-row"><i style="background:${COVER_LENS[c.id]}"></i>${esc(c.name)}</div>`).join("");
  } else {
    const cols = RAMPS[lens.palette];
    const b = lens.breaks;
    const label = (v) => fmt(lens.fmt, v);
    body = cols.slice(0, b.length + 1).map((c, k) => {
      const t = k === 0 ? `&lt; ${label(b[0])}` : k === b.length ? `≥ ${label(b[k - 1])}` : `${label(b[k - 1])} – ${label(b[k])}`;
      return `<div class="lg-row"><i style="background:${c}"></i>${t}</div>`;
    }).reverse().join("") + `<div class="lg-row"><i style="background:#555"></i>no data</div>`;
  }
  el.innerHTML = `<div class="lg-title">${esc(lens.title)}${lens.year ? ` <span class="muted">(${esc(lens.year)})</span>` : ""}</div>
    ${body}<div class="lg-src">Source: ${srcLink(sources, lens.source)}${lens.note ? `<div class="muted">${esc(lens.note)}</div>` : ""}</div>`;
}

export function showTooltip(html, x, y) {
  const t = $("tooltip");
  t.innerHTML = html; t.hidden = false;
  const r = t.getBoundingClientRect();
  t.style.left = Math.min(window.innerWidth - r.width - 8, x + 14) + "px";
  t.style.top = Math.min(window.innerHeight - r.height - 8, y + 14) + "px";
}
export const hideTooltip = () => { $("tooltip").hidden = true; };

const row = (k, v, src) => `<div class="kv"><span>${k}</span><b>${v}</b>${src ? `<em>${src}</em>` : ""}</div>`;

export function openStatePanel(st, ctx) {
  const { sources, nation, stateColor, cities, onClose, onCity } = ctx;
  const s = st.stats;
  const yr = (f) => (s[f + "_year"] ? ` <span class="muted">${esc(s[f + "_year"])}</span>` : "");
  const share = s.population_2011 ? (100 * s.population_2011 / nation.population).toFixed(1) + "% of India" : "";
  const myCities = cities.filter((c) => c.state === st.id);
  $("panel").innerHTML = `
    <button class="close icon-btn" aria-label="Close">✕</button>
    <div class="p-head" style="--accent:${stateColor[st.id]}"><span class="p-badge">${esc(st.abbr)}</span>
      <div><h2>${esc(st.name)}</h2><div class="muted">${esc(st.type)} · ${int(st.area_km2)} km²<sup title="Computed from the Datameet boundary polygon (includes areas claimed by India).">*</sup></div></div></div>
    <h3>People <span class="muted">Census 2011</span></h3>
    ${row("Population", int(s.population_2011), share)}
    ${row("Density", s.density_2011 != null ? int(s.density_2011) + " / km²" : "—")}
    ${row("Literacy (7+)", pct(s.literacy_2011), s.literacy_m_2011 != null ? `M ${pct(s.literacy_m_2011)} · F ${pct(s.literacy_f_2011)}` : "")}
    ${row("Urban share", pct(s.urban_2011))}
    ${row("Sex ratio", s.sex_ratio_2011 ? s.sex_ratio_2011 + " F / 1000 M" : "—")}
    ${row("Workers", pct(s.workers_2011), "share of population")}
    <h3>Economy <span class="muted">RBI Handbook 2024-25</span></h3>
    ${row("GSDP" + yr("gsdp"), inrBig(s.gsdp), "current prices")}
    ${row("Per-capita NSDP" + yr("pc_nsdp"), inr(s.pc_nsdp), "current prices")}
    <h3>Land &amp; power</h3>
    ${row("Forest cover" + yr("forest_km2"), s.forest_km2 != null ? int(s.forest_km2) + " km²" : "—", s.forest_pct != null ? pct(s.forest_pct) + " of area" : "")}
    ${row("Installed power" + yr("capacity_mw"), s.capacity_mw != null ? int(s.capacity_mw) + " MW" : "—", s.capacity_mw_note || "")}
    ${row("Power per person" + yr("pc_power_kwh"), s.pc_power_kwh != null ? int(s.pc_power_kwh) + " kWh" : "—")}
    ${row("Normal rainfall" + yr("rain_mm"), s.rain_mm != null ? int(s.rain_mm) + " mm / yr" : "—", s.rain_mm != null ? `Jun–Sep ${int(s.rain_jjas_mm)} mm · mean of ${s.rain_districts} IMD districts` : "")}
    ${row("Working mines" + yr("mines"), s.mines != null ? int(s.mines) : "—", s.mines != null ? `${s.mines_metal} metalliferous · ${s.mines_nonmetal} non-metalliferous` : "")}
    ${s.coal_mt != null ? row("Coal production" + yr("coal_mt"), s.coal_mt + " Mt", s.coal_mines + " producing mines") : ""}
    ${myCities.length ? `<h3>Cities on the map</h3><div class="chips">${myCities.map((c) => `<button class="chip" data-city="${c.id}">${esc(c.name)} · ${compact(c.pop)}</button>`).join("")}</div>` : ""}
    <div class="p-src">Sources: ${srcLink(sources, "census2011", "Census 2011")} · ${srcLink(sources, "rbi_t21", "RBI T21")} · ${srcLink(sources, "rbi_t19", "RBI T19")} · ${srcLink(sources, "rbi_t99", "RBI T99 (ISFR)")} · ${srcLink(sources, "rbi_t140", "RBI T140")} · ${srcLink(sources, "rbi_t138", "RBI T138")} · ${srcLink(sources, "imd_rain", "IMD")} · ${srcLink(sources, "mom_mines", "Ministry of Mines")} · ${srcLink(sources, "moc_coal", "Ministry of Coal")} · ${srcLink(sources, "datameet", "Datameet")}</div>`;
  wirePanel(onClose, onCity);
}

export function openCityPanel(c, ctx) {
  const { sources, states, stateColor, resources, onClose, onState } = ctx;
  const st = states[c.state];
  const near = resources.items.filter((r) => (r.x - c.x) ** 2 + (r.y - c.y) ** 2 <= 60 * 60);
  const byFuel = {};
  near.filter((r) => r.kind === "power").forEach((r) => { byFuel[r.type] = (byFuel[r.type] || 0) + r.mw; });
  const mins = near.filter((r) => r.kind === "mineral");
  const kind = c.level === "UA" ? "urban agglomeration" : "city";
  $("panel").innerHTML = `
    <button class="close icon-btn" aria-label="Close">✕</button>
    <div class="p-head" style="--accent:${stateColor[c.state]}"><span class="p-badge">${c.capital ? "★" : "◉"}</span>
      <div><h2>${esc(c.name)}</h2><div class="muted">${esc(c.census_name)} · <a href="#" data-state="${st.id}">${esc(st.name)}</a>${c.capital ? " · National capital" : ""}</div></div></div>
    <div class="big">${int(c.pop)} <span class="muted">people, Census ${c.pop_year} (${kind})</span></div>
    ${row("Males / females", `${compact(c.males)} / ${compact(c.females)}`)}
    ${row("Sex ratio", c.sex_ratio + " F / 1000 M", `child (0–6): ${c.child_sex_ratio}`)}
    ${row("Literacy (7+)", pct(c.literacy), `M ${pct(c.literacy_m)} · F ${pct(c.literacy_f)}`)}
    <h3>Within 60 km</h3>
    ${row("Power stations on the map", String(c.plants_60km), int(c.power_mw_60km) + " MW")}
    ${Object.keys(byFuel).length ? `<div class="chips">${Object.entries(byFuel).sort((a, b) => b[1] - a[1]).map(([f, mw]) => `<span class="chip">${esc(f)} ${int(mw)} MW</span>`).join("")}</div>` : ""}
    ${mins.length ? row("Mineral facilities (USGS)", String(mins.length), mins.slice(0, 3).map((m) => esc(m.commodity)).join(", ")) : ""}
    <div class="p-src">Sources: ${srcLink(sources, "census2011_ua", "Census 2011")} · ${srcLink(sources, "cea_dgr", "CEA")} · ${srcLink(sources, "gppd", "WRI GPPD")} · ${srcLink(sources, "minfac", "USGS")} · position ${srcLink(sources, "geonames", "GeoNames")}. Census figures are provisional totals for the ${kind}, not the municipal corporation alone.</div>`;
  wirePanel(onClose, null, onState);
}

export function openResourcePanel(r, ctx) {
  const { sources, onClose } = ctx;
  const isP = r.kind === "power", isCea = r.src === "cea";
  let body = "", src = "";
  if (isP && isCea) {
    body = row("Monitored capacity", int(r.mw) + " MW") + row("Generation this FY", int(r.gen_fy_mu) + " MU", "1 Apr to report date") +
      row("Sector", esc(r.sector || "—")) + row("State", esc(r.state_name || "—"));
    src = `${srcLink(sources, "cea_dgr", "CEA Daily Generation Report")} · position from ${srcLink(sources, "gppd", "WRI GPPD")} (“${esc(r.pos_name)}”)`;
  } else if (isP) {
    body = row("Capacity", int(r.mw) + " MW") + (r.year ? row("Commissioned", String(r.year)) : "") + (r.owner ? row("Owner", esc(r.owner)) : "");
    src = srcLink(sources, "gppd", "WRI Global Power Plant Database v1.3 (2021)");
  } else {
    body = (r.capacity ? row("Capacity", esc(r.capacity) + " " + esc(r.units)) : "") + row("Status", esc(r.status || "—")) + (r.operator ? row("Operator", esc(r.operator)) : "") + (r.year ? row("Record year", String(r.year)) : "");
    src = srcLink(sources, "minfac", "USGS Mineral facilities of Asia & Pacific");
  }
  $("panel").innerHTML = `
    <button class="close icon-btn" aria-label="Close">✕</button>
    <div class="p-head"><span class="p-badge">${isP ? "⚡" : "⛏"}</span><div><h2>${esc(r.name)}</h2>
      <div class="muted">${isP ? esc(r.type) + (isCea ? " station" : " power plant") : esc(r.commodity) + " · " + esc(r.fac_type)}</div></div></div>
    ${body}
    <div class="p-src">Source: ${src}</div>`;
  wirePanel(onClose);
}

function wirePanel(onClose, onCity, onState) {
  const p = $("panel"); p.hidden = false; p.scrollTop = 0;
  p.querySelector(".close").onclick = onClose;
  p.querySelectorAll("[data-city]").forEach((b) => (b.onclick = () => onCity && onCity(b.dataset.city)));
  p.querySelectorAll("[data-state]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); onState && onState(+b.dataset.state); }));
}
export const closePanel = () => { $("panel").hidden = true; };

export function initSources(sources) {
  const m = $("sources");
  $("sources-body").innerHTML = `<h2>Sources &amp; credits</h2>
    <p>Every number on this map comes from one of the public datasets below, processed by <code>scripts/build.py</code>. Official Indian sources (Census of India, RBI, IMD and the Ministries of Mines and Coal via data.gov.in, CEA) are used wherever one is openly available; each figure is labelled with its year. Code is MIT-licensed; data keeps its own licence (data.gov.in data: Government Open Data License – India).</p>
    <table class="src-table"><thead><tr><th>Dataset</th><th>Year</th><th>Licence</th><th>Used for</th></tr></thead><tbody>
    ${sources.map((s) => `<tr><td><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a><div class="muted">${esc(s.publisher)}</div></td><td>${esc(s.year)}</td><td>${esc(s.license)}</td><td>${esc(s.used_for)}</td></tr>`).join("")}
    </tbody></table>
    <p class="muted">Boundaries are from the Datameet community dataset and are used for visualisation only; they are not an authoritative depiction of international borders.</p>`;
  const open = (e) => { e && e.preventDefault(); m.hidden = false; };
  $("btn-sources").onclick = open; $("credit-sources").onclick = open;
  m.addEventListener("click", (e) => { if (e.target === m || e.target.closest("[data-close]")) m.hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") m.hidden = true; });
}

export function initSearch(cities, states, onCity, onState) {
  const inp = $("search-input"), out = $("search-results");
  const items = [...cities.map((c) => ({ kind: "city", id: c.id, label: c.name, sub: states[c.state].name, alt: c.alt })),
                 ...states.map((s) => ({ kind: "state", id: s.id, label: s.name, sub: s.type, alt: s.abbr }))];
  let res = [];
  const render = () => {
    const q = inp.value.trim().toLowerCase();
    if (!q) { out.hidden = true; return; }
    res = items.filter((it) => it.label.toLowerCase().includes(q) || (it.alt || "").toLowerCase().includes(q)).slice(0, 8);
    out.hidden = !res.length;
    out.innerHTML = res.map((r, k) => `<div class="sr" data-k="${k}"><b>${esc(r.label)}</b> <span class="muted">${esc(r.sub)}</span></div>`).join("");
  };
  const pick = (r) => { out.hidden = true; inp.value = ""; inp.blur(); r.kind === "city" ? onCity(r.id) : onState(r.id); };
  inp.addEventListener("input", render);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && res[0]) pick(res[0]); if (e.key === "Escape") { inp.value = ""; render(); inp.blur(); } });
  out.addEventListener("mousedown", (e) => { const d = e.target.closest(".sr"); if (d) pick(res[+d.dataset.k]); });
  document.addEventListener("keydown", (e) => { if (e.key === "/" && document.activeElement !== inp) { e.preventDefault(); inp.focus(); } });
}

export function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 1800);
}
