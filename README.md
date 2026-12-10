# indiaciv — India as a strategy game

The real India drawn like a Civilization-style 4X map: hex terrain from satellite land cover and elevation, rivers, state borders, city banners with population, state panels with official statistics, and lenses that recolour the map. Every number comes from a public dataset, and the in-app **Sources** panel lists each one.

![indiaciv screenshot](docs/screenshot.png)

> Inspired by **[usaciv — the United States as a strategy game](https://karpathy.ai/usaciv/)** by Andrej Karpathy. indiaciv is an independent re-implementation for India; it does not reuse usaciv's code or data.

## What's on the map

| Layer | What it shows | Source (vintage) |
|---|---|---|
| Hex terrain | ~4,900 land hexes (16 km radius). Each has its dominant land cover (forest, cropland, desert, snow, urban…), relief (flat, hills, mountains) and hill shading | MODIS MCD12Q1 land cover (2020); Mapzen/Tilezen terrain tiles |
| Rivers | Ganga, Brahmaputra, Indus, Godavari, Krishna, Narmada, Kaveri and others | Natural Earth 1:10m |
| States & UTs | All 36, with borders, labels and a click-through panel | Datameet boundaries |
| City banners | The 40 largest urban agglomerations, with ★ on Delhi | UN World Urbanization Prospects 2018 (the 2025 figure is a **projection**) |
| State panel | Population, density, literacy, urban share, sex ratio, GSDP, per-capita NSDP, forest cover, installed power, power per person | Census 2011; RBI Handbook of Statistics on Indian States 2024-25 |
| Resources | Power plants of 50 MW and up, by fuel; mines, smelters, refineries and cement plants | WRI Global Power Plant Database v1.3 (2021); USGS mineral facilities (2007–10 records) |

**Lenses:** Income (per-capita NSDP 2024-25) · Economy (GSDP 2024-25) · Density · Literacy · Urban share (Census 2011) · Forest cover (ISFR 2023) · Power per person (2024-25) · Elevation · Land cover.

**Controls:** drag to pan; scroll, pinch or double-click to zoom; click a state, city or resource for its panel. Keys: `/` search · `1`–`9` lenses · `R` toggle resources · `Esc` close. **Share** copies a link to the current view, using the same `#at=x,y,zoom` hash style as usaciv (plus `&lens=…`, `&city=…` or `&state=…`).

## Run it locally

It's a static site with no build step:

```bash
git clone <this repo> && cd indiaciv
python3 -m http.server 8000
# open http://localhost:8000
```

You need a server because the browser won't `fetch()` JSON from `file://`. Any static host works: GitHub Pages, Netlify, `npx serve` and so on.

### Deploying to GitHub Pages
Settings → Pages → Deploy from branch → `main` / root. Every path is relative, so the site works under `https://<user>.github.io/indiaciv/`. If you want link previews to show the image, set the `og:image` URL in `index.html` to an absolute URL.

## Regenerate the data

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python scripts/fetch.py     # downloads raw datasets into raw/ (git-ignored, ~70 MB)
python scripts/build.py     # writes data/*.json (~0.7 MB total)
```

`build.py` types in no numbers by hand. It reads each figure from a downloaded file and records the dataset in `data/sources.json`. Derivation rules (Telangana and Ladakh split from Census 2011 districts, terrain classification thresholds and so on) are commented in the script and listed in [DATA_SOURCES.md](DATA_SOURCES.md).

### Screenshots / smoke test
```bash
npm install                  # installs Playwright only
python3 -m http.server 8000 &
CHROME=/usr/bin/google-chrome npm run screenshot   # writes docs/*.png and fails on any console error
```

## Project layout

```
index.html, css/style.css
js/main.js       bootstrapping, camera input, cache, URL hash
js/hex.js        pointy-top odd-r hex grid maths
js/world.js      world.json -> terrain colours, borders, lens colours
js/render.js     static map layer (hexes, glyphs, rivers, borders, labels, resources)
js/banners.js    city banners
js/ui.js         top bar, lens dock, legend, panels, sources, search
data/*.json      generated, committed so Pages can serve it
scripts/         fetch.py, build.py, screenshot.mjs
```

## Data caveats (read before quoting)

- **Census 2011 is old.** India's next census hadn't been published when this data was built, so population, density, literacy and urban share are 2011 values. They're labelled that way everywhere.
- **City populations are UN WUP 2018 figures for urban agglomerations.** The banner shows the 2025 *projection*. These don't match municipal-corporation counts.
- **Per-capita income is per-capita NSDP.** That's the per-capita measure RBI publishes; it is not per-capita GSDP.
- **Areas and densities** are computed from the Datameet polygons, which include areas claimed by India in J&K and Ladakh. So Ladakh's density and forest share are lower than official figures that use administered area.
- **Boundaries are for visualisation only** and are not an authoritative depiction of international borders.

## Next steps (not in v1)

- District-level lenses. Census 2011 district data is already in the raw PCA file; it needs district boundaries.
- Rainfall lens. IMD sub-division rainfall is published (RBI Table 102), but sub-divisions don't map cleanly onto states, so v1 leaves it out.
- Census 2011 urban-agglomeration counts next to the UN estimates. v1 found no clean official machine-readable table for these.
- Newer mineral data. The USGS records are from 2007–10; Indian Bureau of Mines/GSI point data would be better.
- Minimap, yield-style city scores, trade/port and rail layers, a PNG share card.

## Licence

Code: [MIT](LICENSE). Data: each dataset keeps its own licence (CC BY 4.0, CC BY 3.0 IGO, public domain, Government of India open data, RBI). See [DATA_SOURCES.md](DATA_SOURCES.md). Contributions are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).
